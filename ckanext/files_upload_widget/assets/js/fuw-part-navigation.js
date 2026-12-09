/**
 * Moving between the windows of the modal (upload, URL, gallery, selected files)
 * and the limit on the number of files.
 *
 * Methods of the `file-upload-widget` CKAN module. They are mixed into the module by
 * file-upload-widget.js, so `this` is the module instance.
 */
(function () {
    "use strict";

    const { notify } = window.fuw;

    window.fuw.parts = window.fuw.parts || {};

    window.fuw.parts.navigation = function ($, _) {
        return {
            /**
             * "Browse files" is a button, which opens the dialog of the hidden
             * file input. A label can't take focus, a button can.
             */
            _onFileInputTriggered: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this.fileInput.val("");
                this.fileInput.get(0).click();
            },

            _onUrlInputTriggered: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this._returnFocusTo = this.urlInputBtn;
                this._enableUrlWindow();
                this.mainWindow.hideEl();
                this.cancelBtn.showEl();
                this._focusCurrentWindow();
            },

            _onMediaInputTriggered: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this._returnFocusTo = this.mediaInputBtn;
                this._enableMediaWindow();
                this._ensureGalleryLoaded();
                this.mainWindow.hideEl();
                this.cancelBtn.showEl();
                this._focusCurrentWindow();
            },

            _onCancelAction: function (e) {
                this._disableUrlWindow();
                this._disableMediaWindow();

                this._toggleSelectionWindow(false);
                this.cancelBtn.hideEl();
                this.mainWindow.showEl();
                this._focusCurrentWindow();
            },

            _enableUrlWindow: function () {
                this.urlWindow.find("input").prop("disabled", false);
                this.urlWindow.showEl();
            },

            _disableUrlWindow: function () {
                this.urlWindow.find("input").prop("disabled", true);
                this.urlWindow.hideEl();
            },

            _enableMediaWindow: function () {
                this.mediaWindow.find("input").prop("disabled", false);
                this.mediaWindow.showEl();
            },

            _disableMediaWindow: function () {
                this.mediaWindow.find("input").prop("disabled", true);
                this.mediaWindowFooter.hideEl();
                this.mediaWindow.hideEl();
            },

            _onCloseSelectedFiles: function (e) {
                this._toggleSelectionWindow(false);
                this.cancelBtn.hideEl();
                this.urlWindow.hideEl();
                this.mediaWindow.hideEl();
                this.mainWindow.showEl();
                this._focusCurrentWindow();
            },

            _onOpenSelectedFiles: function (e) {
                this._returnFocusTo = this.openSelectedFilesBtn;
                this._toggleSelectionWindow(true);
                this._focusCurrentWindow();
            },

            /**
             * Single file mode: the file is in place, so go back to the main
             * window and close the modal.
             */
            _finishSingle: function () {
                this._onCloseSelectedFiles();

                const modal = this.modalEl;
                const instance =
                    window.bootstrap &&
                    window.bootstrap.Modal &&
                    window.bootstrap.Modal.getInstance(modal.get(0));

                if (instance) {
                    instance.hide();
                } else if ($.fn.modal) {
                    modal.modal("hide");
                }
            },

            _toggleFileSelectionWindow: function (flag) {
                this._toggleSelectionWindow(flag);

                if (!flag) {
                    this.mainWindow.showEl();
                    this.cancelBtn.hideEl();
                }
            },

            /**
             * Show or hide the list of selected files. It's drawn over the
             * other windows, so while it's open they are made inert: they
             * can't take focus and screen readers skip them.
             *
             * @param {Boolean} flag
             */
            _toggleSelectionWindow: function (flag) {
                this.selectionWindow.toggleEl(flag);
                this.baseContent.prop("inert", !!flag);
                this.baseContent.attr("aria-hidden", flag ? "true" : null);
            },

            /**
             * Show the list of selected files and move the focus into it.
             * Going back brings the focus to where the user was.
             */
            _openSelectionWindow: function () {
                if (!this._isShown(this.selectionWindow)) {
                    this._returnFocusTo = this._focusedControl();
                }

                this._toggleSelectionWindow(true);
                this._focusCurrentWindow();
            },

            _isShown: function (el) {
                return !el.hasClass("hidden");
            },

            /** The control of the base window that has the focus, if any. */
            _focusedControl: function () {
                const active = $(document.activeElement);

                return this.baseContent.has(active).length ? active : null;
            },

            /**
             * Focusable elements of the modal that the user can reach. Hidden
             * windows (`.hidden`) and the inert one are skipped.
             *
             * @returns {jQuery}
             */
            _focusableElements: function () {
                return this.modalEl
                    .find(
                        'a[href], button, input, select, textarea, [tabindex]'
                    )
                    .filter((_i, el) => {
                        const $el = $(el);

                        return (
                            !el.disabled &&
                            el.type !== "hidden" &&
                            el.getAttribute("tabindex") !== "-1" &&
                            el.style.display !== "none" &&
                            !$el.closest(".hidden, [inert]").length
                        );
                    });
            },

            /**
             * Move the focus to the first sensible element of the window that
             * is on the screen. Hiding the window that had the focus drops the
             * focus on the `body`, which is outside of the modal, so every
             * switch ends with a call to this method.
             */
            _focusCurrentWindow: function () {
                let target;

                if (this._isShown(this.selectionWindow)) {
                    target = this.closeSelectedFilesBtn;
                } else if (this._isShown(this.urlWindow)) {
                    target = this.urlInput;
                } else if (this._isShown(this.mediaWindow)) {
                    target = this.fileSearchInput;
                } else {
                    const reachable = this._focusableElements();

                    // where the user came from, then the list of selected files
                    target = [this._returnFocusTo, this.openSelectedFilesBtn]
                        .filter((el) => el && el.length && reachable.is(el))
                        .concat([this.fileInputBtn])[0];
                    this._returnFocusTo = null;
                }

                if (target && target.length) {
                    target.get(0).focus();
                }
            },

            /** Keep Tab inside of the modal(Bootstrap 5 does it, 3 doesn't). */
            _onModalKeydown: function (e) {
                if (e.key !== "Tab") {
                    return;
                }

                const items = this._focusableElements();

                if (!items.length) {
                    return;
                }

                const first = items.get(0);
                const last = items.get(items.length - 1);
                const active = document.activeElement;
                const inside = items.is(active);

                if (e.shiftKey && (active === first || !inside)) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && (active === last || !inside)) {
                    e.preventDefault();
                    first.focus();
                }
            },

            _onModalShown: function () {
                this._focusCurrentWindow();
            },

            /** Say something to screen readers, inside of the modal. */
            _announce: function (text) {
                notify.announce(text, this.statusEl.get(0));
            },

            _toggleSelectedFilesButton: function () {
                const selected =
                    this.state.count() + this.state.restoring.size;

                this.openSelectedFilesBtn.find("span").text(selected);
                this.openSelectedFilesBtn.toggleEl(selected);
                this._announce(
                    _("Selected files: %(count)s", { count: selected })
                );
            },

            _onUrlKeydown: function (e) {
                if (e.key === "Enter") {
                    e.preventDefault();
                    this._onUrlImport(e);
                }
            },

            _onSearchKeydown: function (e) {
                if (e.key === "Enter") {
                    e.preventDefault();
                }
            },

            _showLimitError: function () {
                notify.error({
                    message: _("You have reached the maximum number of files (%(limit)s).", { limit: this.state.maxFiles }),
                });
            },

            /**
             * Block the event and notify the user if no more files can be added.
             *
             * @param {Event} e
             * @returns {Boolean} - is file number limit reached flag
             */
            _isFileNumLimitReached: function (e) {
                if (this.state.slotsLeft() > 0) {
                    return false;
                }

                e.preventDefault();
                this._showLimitError();

                return true;
            },
        };
    };
})();
