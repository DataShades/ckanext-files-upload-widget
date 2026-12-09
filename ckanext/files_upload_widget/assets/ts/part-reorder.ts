/**
 * Changing the order of the selected files: dragging an item by its handle
 * or moving it with the arrow keys. The order of the saved files is the
 * order of the IDs in the field value.
 *
 * The drag uses pointer events, not the HTML drag and drop: it works the same
 * for a mouse, a pen and a finger, and doesn't conflict with dropping files
 * into the widget. The item follows the pointer in the DOM, the state is
 * updated once the item is dropped.
 *
 * Methods of the `file-upload-widget` CKAN module, see widget.ts.
 */
import { _ } from "./i18n";
import type { Widget } from "./widget";

/** The item that is being dragged */
export interface ReorderDrag {
    el: JQuery;
    /** Where the item was before the drag, to put it back on cancel */
    nextEl: Element | null;
}

/** Distance from the edge of the list, that scrolls it during a drag, px */
const SCROLL_EDGE = 40;
const SCROLL_STEP = 10;

export class ReorderPart {
    _onReorderStart(this: Widget, e: JQuery.TriggeredEvent): void {
        const original = e.originalEvent as PointerEvent | undefined;

        // primary button only. A single file has nothing to reorder
        if ((original?.button ?? 0) !== 0 || this.state.single || this.reorderDrag) {
            return;
        }

        const handle = e.currentTarget as HTMLElement;
        const fileEl = $(handle).closest(this.const.selectedFileItem);

        // no text selection, no scrolling on touch
        e.preventDefault();

        if (original?.pointerId !== undefined) {
            handle.setPointerCapture?.(original.pointerId);
        }

        this.reorderDrag = { el: fileEl, nextEl: fileEl.get(0)!.nextElementSibling };
        fileEl.addClass("fuw-dragging");

        // Not on the handle: the item is moved in the DOM during the drag,
        // and a moved element may lose the pointer capture.
        const ns = this._reorderNamespace();

        $(document)
            .on(`pointermove${ns}`, (ev) => this._onReorderMove(ev))
            .on(`pointerup${ns} pointercancel${ns}`, (ev) => this._onReorderEnd(ev));
    }

    /** jQuery event namespace of the document listeners of this widget */
    _reorderNamespace(this: Widget): string {
        return `.fuwReorder${this.options.instanceId}`;
    }

    _onReorderMove(this: Widget, e: JQuery.TriggeredEvent): void {
        const drag = this.reorderDrag;

        if (!drag) {
            return;
        }

        const y = (e.originalEvent as PointerEvent | undefined)?.clientY ?? 0;

        this._scrollListDuringDrag(y);

        // before the first item whose middle is below the pointer
        const before = this.selectedFilesContainer
            .children(this.const.selectedFileItem)
            .not(drag.el)
            .toArray()
            .find((el) => {
                const rect = el.getBoundingClientRect();

                return y < rect.top + rect.height / 2;
            });

        const dragged = drag.el.get(0)!;

        if (before) {
            if (dragged.nextElementSibling !== before) {
                before.before(dragged);
            }
        } else if (dragged.nextElementSibling) {
            this.selectedFilesContainer.append(dragged);
        }
    }

    _scrollListDuringDrag(this: Widget, y: number): void {
        const list = this.selectedFilesContainer.get(0);

        if (!list) {
            return;
        }

        const rect = list.getBoundingClientRect();

        if (y < rect.top + SCROLL_EDGE) {
            list.scrollTop -= SCROLL_STEP;
        } else if (y > rect.bottom - SCROLL_EDGE) {
            list.scrollTop += SCROLL_STEP;
        }
    }

    _onReorderEnd(this: Widget, e: JQuery.TriggeredEvent): void {
        const drag = this.reorderDrag;

        if (!drag) {
            return;
        }

        this.reorderDrag = null;
        drag.el.removeClass("fuw-dragging");
        $(document).off(this._reorderNamespace());

        // the browser took over the pointer (e.g. scrolling): put it back
        if (e.type === "pointercancel") {
            if (drag.nextEl && drag.nextEl.parentNode) {
                drag.nextEl.before(drag.el.get(0)!);
            } else {
                this.selectedFilesContainer.append(drag.el);
            }

            return;
        }

        this._commitOrder(drag.el);
    }

    /** Arrow keys move the item by one position, Home/End to the edges. */
    _onReorderKeydown(this: Widget, e: JQuery.KeyDownEvent): void {
        const fileEl = $(e.currentTarget).closest(this.const.selectedFileItem);
        const all = this.selectedFilesContainer.children(this.const.selectedFileItem);
        const idx = all.index(fileEl);
        const target = {
            ArrowUp: idx - 1,
            ArrowDown: idx + 1,
            Home: 0,
            End: all.length - 1,
        }[e.key];

        if (target === undefined) {
            return;
        }

        // the list must not scroll instead
        e.preventDefault();

        if (target < 0 || target >= all.length || target === idx) {
            return;
        }

        if (target < idx) {
            all.eq(target).before(fileEl);
        } else {
            all.eq(target).after(fileEl);
        }

        // a node that is moved loses the focus
        (e.currentTarget as HTMLElement).focus();
        fileEl.get(0)!.scrollIntoView?.({ block: "nearest" });

        this._commitOrder(fileEl);
    }

    /** Take the order from the list and save it into the state and the field value. */
    _commitOrder(this: Widget, fileEl: JQuery): void {
        const all = this.selectedFilesContainer.children(this.const.selectedFileItem);
        const ids = all.toArray().map((el) => el.getAttribute(this.const.attrFileId) || "");

        if (!this.state.reorder(ids)) {
            return;
        }

        this._updateFileIdsInput();
        this._announce(
            _("%(name)s, position %(position)s of %(total)s", {
                name: fileEl.attr(this.const.attrFileName) || "",
                position: all.index(fileEl) + 1,
                total: all.length,
            }),
        );
    }
}
