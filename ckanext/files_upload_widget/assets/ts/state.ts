/**
 * The state of the widget: which files are selected, which of them are
 * saved into the field value, how many more can be added. Contains no DOM
 * or network code.
 */
import { TYPE, type FileDetails, type Item, type NewItem } from "./types";

export { TYPE };

export class Selection {
    /** Infinity when there is no limit */
    maxFiles: number;
    /**
     * A field for a single file: a new file replaces the current one
     * instead of hitting the limit.
     */
    single: boolean;
    /** Selected files, in the display order */
    items: Item[] = [];
    /**
     * IDs from the initial field value that are not resolved into
     * items yet. They must survive until the resolution is done.
     */
    restoring = new Set<string>();
    /**
     * The initial field value. Restored items are resolved in any order,
     * this one puts them back where they were.
     */
    restoreOrder: string[] = [];

    /** @param opts.maxFiles - 0/falsy means unlimited */
    constructor({ maxFiles = 0 }: { maxFiles?: number | string } = {}) {
        this.maxFiles = Number(maxFiles) || Infinity;
        this.single = this.maxFiles === 1;
    }

    // ---- limits ----------------------------------------------------

    count(): number {
        return this.items.length;
    }

    /** Number of files that can still be added to the field. */
    slotsLeft(): number {
        if (this.single) {
            // the current file can be replaced, unless it's being uploaded
            return this.items.some((item) => item.uploading) ? 0 : 1;
        }

        return Math.max(this.maxFiles - this.items.length - this.restoring.size, 0);
    }

    // ---- items -----------------------------------------------------

    find(id: string | null | undefined): Item | null {
        return this.items.find((item) => item.id === String(id)) || null;
    }

    isDuplicate(item: NewItem): boolean {
        const id = String(item.id);

        return (
            this.restoring.has(id) ||
            this.items.some((existing) => {
                if (existing.id === id) {
                    return true;
                }

                if (item.type === TYPE.url) {
                    return existing.type === TYPE.url && existing.name === item.name;
                }

                return !!item.signature && existing.signature === item.signature;
            })
        );
    }

    /** @returns the stored item, null if it is a duplicate */
    add(item: NewItem): Item | null {
        const stored: Item = {
            type: TYPE.file,
            uploaded: false,
            uploading: false,
            signature: null,
            file: null,
            previewUrl: null,
            uploadId: null,
            ...item,
            id: String(item.id),
        };

        if (this.isDuplicate(stored)) {
            return null;
        }

        this.items.splice(this._insertIndex(stored.id), 0, stored);

        return stored;
    }

    /**
     * Where a new item goes: to the end, unless it's from the initial value.
     * Then it goes before the first restored item that followed it there.
     */
    _insertIndex(id: string): number {
        const position = this.restoreOrder.indexOf(id);

        if (position === -1) {
            return this.items.length;
        }

        return this._restoredPosition(
            position,
            this.items.map((item) => item.id),
        );
    }

    /**
     * Index in `ids` before the first ID that follows `position` in the
     * initial value, the end of `ids` if there is none.
     */
    _restoredPosition(position: number, ids: string[]): number {
        const next = ids.findIndex((id) => this.restoreOrder.indexOf(id) > position);

        return next === -1 ? ids.length : next;
    }

    /**
     * Put the items into the given order. IDs that are not selected are
     * ignored, items that are not mentioned keep their order at the end.
     *
     * @returns whether the order has changed
     */
    reorder(ids: string[]): boolean {
        const rank = (item: Item) => {
            const idx = ids.indexOf(item.id);

            return idx === -1 ? ids.length : idx;
        };
        // the sort is stable: the items that are not mentioned keep their order
        const sorted = [...this.items].sort((a, b) => rank(a) - rank(b));
        const changed = sorted.some((item, idx) => item !== this.items[idx]);

        this.items = sorted;

        return changed;
    }

    /**
     * Remove an item. Items that are being uploaded cannot be removed.
     *
     * @returns the removed item
     */
    remove(id: string | null | undefined): Item | null {
        const item = this.find(id);

        if (!item || item.uploading) {
            return null;
        }

        this.items.splice(this.items.indexOf(item), 1);

        return item;
    }

    setUploading(id: string | null | undefined, flag: boolean): Item | null {
        const item = this.find(id);

        if (item) {
            item.uploading = !!flag;
        }

        return item;
    }

    /** Replace a pseudo ID with the ID of the uploaded file. */
    markUploaded(pseudoId: string | null | undefined, result: Pick<FileDetails, "id" | "size">): Item | null {
        const item = this.find(pseudoId);

        if (!item) {
            return null;
        }

        Object.assign(item, {
            id: String(result.id),
            size: result.size,
            uploaded: true,
            uploading: false,
            file: null,
            previewUrl: null,
            uploadId: null,
        });

        return item;
    }

    /**
     * Remove everything that is selected, including the IDs that are
     * still being restored. Items that are being uploaded stay.
     *
     * @returns removed items
     */
    clear(): Item[] {
        const removed = this.items.filter((item) => !item.uploading);

        this.items = this.items.filter((item) => !removed.includes(item));
        this.restoring.clear();

        return removed;
    }

    /**
     * Remove everything but the item, including the IDs that are still
     * being restored. Items that are being uploaded stay.
     *
     * @returns removed items
     */
    keepOnly(id: string): Item[] {
        const removed = this.items.filter((item) => item.id !== String(id) && !item.uploading);

        this.items = this.items.filter((item) => !removed.includes(item));
        this.restoring.clear();

        return removed;
    }

    /** Items that are not saved into the field value */
    unsaved(): Item[] {
        return this.items.filter((item) => !item.uploaded);
    }

    /**
     * Remove all the unsaved items that are not being uploaded
     *
     * @returns removed items
     */
    discardUnsaved(): Item[] {
        const removed = this.unsaved().filter((item) => !item.uploading);

        this.items = this.items.filter((item) => !removed.includes(item));

        return removed;
    }

    // ---- field value -----------------------------------------------

    /**
     * IDs for the field value: saved files in the display order. The ones
     * we haven't managed to resolve yet keep their place from the initial
     * value.
     */
    ids(): string[] {
        const ids = this.items.filter((item) => item.uploaded).map((item) => item.id);

        this.restoreOrder.forEach((id, position) => {
            if (this.restoring.has(id) && !ids.includes(id)) {
                ids.splice(this._restoredPosition(position, ids), 0, id);
            }
        });

        return ids;
    }

    startRestore(ids: string[]): void {
        ids.forEach((id) => this.restoring.add(String(id)));
        this.restoreOrder = ids.map(String);
    }

    finishRestore(id: string): void {
        this.restoring.delete(String(id));
    }

    // ---- statics ---------------------------------------------------

    /** Split the field value into the list of unique IDs */
    static parseIds(value: unknown): string[] {
        const ids = String(value || "")
            .split(",")
            .map((id) => id.trim())
            .filter((id) => id);

        return [...new Set(ids)];
    }

    /**
     * Check the file against the syntax of the `accept` attribute.
     * The browser dialog checks it, but drag and drop doesn't.
     */
    static isAccepted(file: { name?: string; type?: string }, accept: string | null | undefined): boolean {
        const rules = String(accept || "")
            .split(",")
            .map((rule) => rule.trim().toLowerCase())
            .filter((rule) => rule && rule !== "*" && rule !== "*/*");

        if (!rules.length) {
            return true;
        }

        const name = (file.name || "").toLowerCase();
        const type = (file.type || "").toLowerCase();

        return rules.some((rule) => {
            if (rule.startsWith(".")) {
                return name.endsWith(rule);
            }

            if (rule.endsWith("/*")) {
                return type.startsWith(rule.slice(0, -1));
            }

            return type === rule;
        });
    }
}
