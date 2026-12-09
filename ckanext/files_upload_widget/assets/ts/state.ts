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
            ...item,
            id: String(item.id),
        };

        if (this.isDuplicate(stored)) {
            return null;
        }

        this.items.push(stored);

        return stored;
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
     * IDs for the field value: saved files in the display order, followed
     * by the ones we haven't managed to resolve yet.
     */
    ids(): string[] {
        const ids = this.items.filter((item) => item.uploaded).map((item) => item.id);

        this.restoring.forEach((id) => {
            if (!ids.includes(id)) {
                ids.push(id);
            }
        });

        return ids;
    }

    startRestore(ids: string[]): void {
        ids.forEach((id) => this.restoring.add(String(id)));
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
