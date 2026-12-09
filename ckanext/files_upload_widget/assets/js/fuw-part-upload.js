/**
 * Uploading selected files through the ckanext-files adapters: progress, success
 * and failure.
 *
 * Methods of the `file-upload-widget` CKAN module. They are mixed into the module by
 * file-upload-widget.js, so `this` is the module instance.
 */
(function () {
    "use strict";

    const { utils, TYPE, notify } = window.fuw;

    window.fuw.parts = window.fuw.parts || {};

    window.fuw.parts.upload = function ($, _) {
        return {
            _onUploadSelectedFile: function (e) {
                const fileItem = $(e.target).closest(this.const.selectedFileItem);

                this._uploadFile(fileItem.attr(this.const.attrFileId));
            },

            _onUploadAllSelectedFiles: function (e) {
                this.state.unsaved().forEach((item) => this._uploadFile(item.id));
            },

            /**
             * Upload an item. Does nothing if it's already uploaded or in progress.
             *
             * @param {String} fileId
             */
            _uploadFile: function (fileId) {
                const item = this.state.find(fileId);

                if (!item || item.uploaded || item.uploading) {
                    return;
                }

                let file = item.file;

                if (item.type === TYPE.url) {
                    // use url both as a content and file name
                    file = new File([item.name], item.name, {
                        type: "text/plain",
                    });
                    file.fuw_type = TYPE.url;
                    file.id = item.id;
                }

                if (!file) {
                    return notify.error({
                        title: item.name,
                        message: _("The file is not available anymore. Select it again."),
                    });
                }

                this.state.setUploading(item.id, true);

                const fileItem = this._getFileItemById(item.id);

                fileItem.attr(this.const.attrFileUploading, true);

                // the button that started the upload disappears, don't lose the focus
                const hadFocus = fileItem
                    .find(this.const.selectedFileControl)
                    .has(document.activeElement).length;

                fileItem.find(this.const.selectedFileControl).hideEl();

                if (hadFocus) {
                    this.closeSelectedFilesBtn.get(0).focus();
                }

                this.progressBars[item.id] = new ProgressBar.Line(
                    fileItem.find(this.const.fileProgressContainer).get(0),
                    { easing: "easeInOut" }
                );
                this.progressBars[item.id].animate(0);

                (item.type === TYPE.url ? this.urlAdapter : this.fileAdapter).upload(
                    file,
                    {}
                );
            },

            _onUploadProgress: function (e) {
                const progressbar = this.progressBars[e.detail.file.id];

                if (progressbar && e.detail.total) {
                    progressbar.animate(e.detail.loaded / e.detail.total);
                }
            },

            _destroyProgressBar: function (fileId) {
                const progressBar = this.progressBars[fileId];

                if (progressBar) {
                    progressBar.destroy();
                    delete this.progressBars[fileId];
                }
            },

            /**
             * Triggers when the file upload is finished.
             *
             * We have to remove the progress bar and replace the file id with the
             * real file id. And the gallery must be refreshed on its next opening.
             *
             * @param {Event} e - event
             */
            _onFinishUpload: function (e) {
                const pseudoId = e.detail.file.id;
                const result = e.detail.result;
                const fileItem = this._getFileItemById(pseudoId);

                this._destroyProgressBar(pseudoId);
                this._revokePreview(this.state.find(pseudoId));

                const item = this.state.markUploaded(pseudoId, result);

                if (item) {
                    fileItem
                        .attr(this.const.attrFileId, item.id)
                        .attr(this.const.attrFileUploaded, true)
                        .attr(this.const.attrFileUploading, false)
                        .attr(this.const.attrFileSize, item.size);
                    fileItem.find(".file-tile--file-upload").remove();
                    fileItem.find(this.const.selectedFileControl).showEl();
                    fileItem
                        .find(".fuw-selected-files--file-size")
                        .text(utils.formatFileSize(item.size));

                    // the local preview is gone together with the local file
                    if (utils.isImageContentType(result.content_type)) {
                        fileItem
                            .find(".file-tile--file-icon object")
                            .attr("data", this.api.downloadUrl(item.id));
                    }
                }

                this._updateFileIdsInput();
                this.galleryStale = true;

                notify.success({
                    title: result.name,
                    message: _("File has been uploaded."),
                });

                if (this.state.single) {
                    this._finishSingle();
                }
            },

            /**
             * Triggers when the file upload fails for some reason.
             *
             * We need to kill the progress bar and show some error message.
             *
             * @param {Event} e - event
             */
            _onFailUpload: function (e) {
                const fileId = e.detail.file.id;

                notify.error({
                    title: e.detail.file.name,
                    message: _("An error occurred while uploading the file."),
                });

                Object.entries(e.detail.reasons || {}).forEach(([key, value]) => {
                    if (!key.startsWith("__")) {
                        notify.error({ message: `${key}: ${utils.formatReason(value)}` });
                    }
                });

                this._destroyProgressBar(fileId);
                this.state.setUploading(fileId, false);

                const fileItem = this._getFileItemById(fileId);

                fileItem.attr(this.const.attrFileUploading, false);
                fileItem.find(this.const.selectedFileControl).showEl();
            },
        };
    };
})();
