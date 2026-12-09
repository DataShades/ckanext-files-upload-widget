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
    const { fmt } = window.fuw.utils;

    window.fuw.parts = window.fuw.parts || {};

    window.fuw.parts.navigation = function ($, _) {
        return {
            _onFileInputTriggered: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this.fileInput.val("");
            },

            _onUrlInputTriggered: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this._enableUrlWindow();
                this.mainWindow.hideEl();
                this.cancelBtn.showEl();
            },

            _onMediaInputTriggered: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this._enableMediaWindow();
                this._ensureGalleryLoaded();
                this.mainWindow.hideEl();
                this.cancelBtn.showEl();
            },

            _onCancelAction: function (e) {
                this._disableUrlWindow();
                this._disableMediaWindow();

                this.selectionWindow.hideEl();
                this.cancelBtn.hideEl();
                this.mainWindow.showEl();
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
                this.selectionWindow.hideEl();
                this.cancelBtn.hideEl();
                this.urlWindow.hideEl();
                this.mediaWindow.hideEl();
                this.mainWindow.showEl();
            },

            _onOpenSelectedFiles: function (e) {
                this.selectionWindow.showEl();
            },

            _toggleFileSelectionWindow: function (flag) {
                this.selectionWindow.toggleEl(flag);

                if (!flag) {
                    this.mainWindow.showEl();
                    this.cancelBtn.hideEl();
                }
            },

            _toggleSelectedFilesButton: function () {
                const selected =
                    this.state.count() + this.state.restoring.size;

                this.openSelectedFilesBtn.find("span").text(selected);
                this.openSelectedFilesBtn.toggleEl(selected);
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
                    message: fmt(
                        _("You have reached the maximum number of files (%(limit)s)."),
                        { limit: this.state.maxFiles }
                    ),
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
