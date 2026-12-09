/**
 * Moving between the windows of the modal (upload, URL, gallery, selected files)
 * and the limit on the number of files.
 *
 * Methods of the `file-upload-widget` CKAN module, see widget.ts.
 */
import { hide, isShown, show, toggle } from "./dom";
import { _ } from "./i18n";
import * as notify from "./notify";
import type { Widget } from "./widget";

/** Anything the limit check can cancel: a jQuery or a DOM event */
type Cancelable = { preventDefault(): void };

export class NavigationPart {
    /**
     * "Browse files" is a button, which opens the dialog of the hidden
     * file input. A label can't take focus, a button can.
     */
    _onFileInputTriggered(this: Widget, e: Cancelable): void {
        if (this._isFileNumLimitReached(e)) {
            return;
        }

        this.fileInput.val("");
        this.fileInput.get(0)?.click();
    }

    _onUrlInputTriggered(this: Widget, e: Cancelable): void {
        if (this._isFileNumLimitReached(e)) {
            return;
        }

        this._returnFocusTo = this.urlInputBtn;
        this._enableUrlWindow();
        hide(this.mainWindow);
        show(this.cancelBtn);
        this._focusCurrentWindow();
    }

    _onMediaInputTriggered(this: Widget, e: Cancelable): void {
        if (this._isFileNumLimitReached(e)) {
            return;
        }

        this._returnFocusTo = this.mediaInputBtn;
        this._enableMediaWindow();
        this._ensureGalleryLoaded();
        hide(this.mainWindow);
        show(this.cancelBtn);
        this._focusCurrentWindow();
    }

    _onCancelAction(this: Widget): void {
        this._disableUrlWindow();
        this._disableMediaWindow();

        this._toggleSelectionWindow(false);
        hide(this.cancelBtn);
        show(this.mainWindow);
        this._focusCurrentWindow();
    }

    _enableUrlWindow(this: Widget): void {
        this.urlWindow.find("input").prop("disabled", false);
        show(this.urlWindow);
    }

    _disableUrlWindow(this: Widget): void {
        this.urlWindow.find("input").prop("disabled", true);
        hide(this.urlWindow);
    }

    _enableMediaWindow(this: Widget): void {
        this.mediaWindow.find("input").prop("disabled", false);
        show(this.mediaWindow);
    }

    _disableMediaWindow(this: Widget): void {
        this.mediaWindow.find("input").prop("disabled", true);
        hide(this.mediaWindowFooter);
        hide(this.mediaWindow);
    }

    _onCloseSelectedFiles(this: Widget): void {
        this._toggleSelectionWindow(false);
        hide(this.cancelBtn);
        hide(this.urlWindow);
        hide(this.mediaWindow);
        show(this.mainWindow);
        this._focusCurrentWindow();
    }

    _onOpenSelectedFiles(this: Widget): void {
        this._returnFocusTo = this.openSelectedFilesBtn;
        this._toggleSelectionWindow(true);
        this._focusCurrentWindow();
    }

    /**
     * Single file mode: the file is in place, so go back to the main
     * window and close the modal.
     */
    _finishSingle(this: Widget): void {
        this._onCloseSelectedFiles();

        const modal = this.modalEl;
        const el = modal.get(0);
        const instance = el && window.bootstrap?.Modal?.getInstance(el);

        if (instance) {
            instance.hide();
        } else if (typeof modal.modal === "function") {
            modal.modal("hide");
        }
    }

    _toggleFileSelectionWindow(this: Widget, flag: boolean): void {
        this._toggleSelectionWindow(flag);

        if (!flag) {
            show(this.mainWindow);
            hide(this.cancelBtn);
        }
    }

    /**
     * Show or hide the list of selected files. It's drawn over the
     * other windows, so while it's open they are made inert: they
     * can't take focus and screen readers skip them.
     */
    _toggleSelectionWindow(this: Widget, flag: boolean): void {
        toggle(this.selectionWindow, flag);
        this.baseContent.prop("inert", !!flag);
        // jQuery removes the attribute on null; its typings don't say so
        this.baseContent.attr("aria-hidden", (flag ? "true" : null) as string);
    }

    /**
     * Show the list of selected files and move the focus into it.
     * Going back brings the focus to where the user was.
     */
    _openSelectionWindow(this: Widget): void {
        if (!isShown(this.selectionWindow)) {
            this._returnFocusTo = this._focusedControl();
        }

        this._toggleSelectionWindow(true);
        this._focusCurrentWindow();
    }

    /** The control of the base window that has the focus, if any. */
    _focusedControl(this: Widget): JQuery | null {
        const active = document.activeElement;

        return active && this.baseContent.has(active).length ? $(active as HTMLElement) : null;
    }

    /**
     * Focusable elements of the modal that the user can reach. Hidden
     * windows (`.hidden`) and the inert one are skipped.
     */
    _focusableElements(this: Widget): JQuery<HTMLElement> {
        return this.modalEl
            .find<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")
            .filter((_i, el) => {
                const control = el as HTMLInputElement;

                return (
                    !control.disabled &&
                    control.type !== "hidden" &&
                    el.getAttribute("tabindex") !== "-1" &&
                    el.style.display !== "none" &&
                    !$(el).closest(".hidden, [inert]").length
                );
            });
    }

    /**
     * Move the focus to the first sensible element of the window that
     * is on the screen. Hiding the window that had the focus drops the
     * focus on the `body`, which is outside of the modal, so every
     * switch ends with a call to this method.
     */
    _focusCurrentWindow(this: Widget): void {
        let target: JQuery;

        if (isShown(this.selectionWindow)) {
            target = this.closeSelectedFilesBtn;
        } else if (isShown(this.urlWindow)) {
            target = this.urlInput;
        } else if (isShown(this.mediaWindow)) {
            target = this.fileSearchInput;
        } else {
            const reachable = this._focusableElements();

            // where the user came from, then the list of selected files
            target = [this._returnFocusTo, this.openSelectedFilesBtn]
                .filter((el): el is JQuery => !!el && el.length > 0 && reachable.is(el))
                .concat([this.fileInputBtn])[0];
            this._returnFocusTo = null;
        }

        target.get(0)?.focus();
    }

    /** Keep Tab inside of the modal(Bootstrap 5 does it, 3 doesn't). */
    _onModalKeydown(this: Widget, e: JQuery.KeyDownEvent): void {
        if (e.key !== "Tab") {
            return;
        }

        const items = this._focusableElements();

        if (!items.length) {
            return;
        }

        const first = items.get(0)!;
        const last = items.get(items.length - 1)!;
        const active = document.activeElement;
        const inside = !!active && items.is(active);

        if (e.shiftKey && (active === first || !inside)) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (active === last || !inside)) {
            e.preventDefault();
            first.focus();
        }
    }

    _onModalShown(this: Widget): void {
        this._focusCurrentWindow();
    }

    /** Say something to screen readers, inside of the modal. */
    _announce(this: Widget, text: string): void {
        notify.announce(text, this.statusEl.get(0));
    }

    _toggleSelectedFilesButton(this: Widget): void {
        const selected = this.state.count() + this.state.restoring.size;

        this.openSelectedFilesBtn.find("span").text(selected);
        toggle(this.openSelectedFilesBtn, selected);
        this._announce(_("Selected files: %(count)s", { count: selected }));
    }

    _onUrlKeydown(this: Widget, e: JQuery.KeyDownEvent): void {
        if (e.key === "Enter") {
            e.preventDefault();
            this._onUrlImport(e);
        }
    }

    _onSearchKeydown(this: Widget, e: JQuery.KeyDownEvent): void {
        if (e.key === "Enter") {
            e.preventDefault();
        }
    }

    _showLimitError(this: Widget): void {
        notify.error({
            message: _("You have reached the maximum number of files (%(limit)s).", { limit: this.state.maxFiles }),
        });
    }

    /**
     * Block the event and notify the user if no more files can be added.
     *
     * @returns is file number limit reached flag
     */
    _isFileNumLimitReached(this: Widget, e: Cancelable): boolean {
        if (this.state.slotsLeft() > 0) {
            return false;
        }

        e.preventDefault();
        this._showLimitError();

        return true;
    }
}
