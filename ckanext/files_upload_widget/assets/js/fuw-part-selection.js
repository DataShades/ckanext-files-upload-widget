/**
 * The files the user has selected: adding local files and URLs, the list of selected
 * files, the field value, restoring the saved value and protecting from an
 * accidental form submission.
 *
 * Methods of the `file-upload-widget` CKAN module. They are mixed into the module by
 * file-upload-widget.js, so `this` is the module instance.
 */
(function () {
    "use strict";

    const { utils, views, Selection, TYPE, notify } = window.fuw;
    const { generateUUID4 } = window.fuw.utils;

    window.fuw.parts = window.fuw.parts || {};

    window.fuw.parts.selection = function ($, _) {
        return {
            _preventDropDefaults: function (e) {
                e.preventDefault();
                e.stopPropagation();
            },

            _highlightDropZone: function (e) {
                this.dropZoneArea.addClass("active");
            },

            _unhighlightDropZone: function (e) {
                this.dropZoneArea.removeClass("active");
            },

            _onDropFile: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this._addLocalFiles(
                    Array.from(e.originalEvent.dataTransfer.files || [])
                );
            },

            /**
             * Pasting into the modal: files and images from the clipboard are
             * added as local files, a pasted URL is added as a URL item. Text
             * pasted into an input stays in the input.
             *
             * @param {Event} e - jQuery paste event
             */
            _onPaste: function (e) {
                const data = (e.originalEvent || e).clipboardData;

                if (!data) {
                    return;
                }

                const files = Array.from(data.files || []);

                if (files.length) {
                    e.preventDefault();

                    if (this._isFileNumLimitReached(e)) {
                        return;
                    }

                    // a copied file keeps its name, a screenshot doesn't have one
                    this._addLocalFiles(
                        files.map((file, i) =>
                            file.name && !/^image\.\w+$/i.test(file.name)
                                ? file
                                : new File(
                                      [file],
                                      utils.pastedFileName(file.type, i),
                                      { type: file.type }
                                  )
                        )
                    );

                    return;
                }

                if (this.options.disableUrl || $(e.target).is("input, textarea")) {
                    return;
                }

                const url = utils.parseUrl(data.getData("text/plain"));

                if (!url) {
                    return;
                }

                e.preventDefault();

                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                this._registerItem({
                    id: generateUUID4(),
                    name: url,
                    size: 0,
                    type: TYPE.url,
                });
            },

            _onFileSelected: function (e) {
                this._addLocalFiles(Array.from(e.target.files || []));

                // the files are tracked by the widget, so the input can be reset.
                // It allows selecting the same file again after it's removed
                this.fileInput.val("");
            },

            /**
             * Validate and register files selected on user's device.
             *
             * @param {File[]} files
             */
            _addLocalFiles: function (files) {
                if (!files.length) {
                    return;
                }

                const slots = this.state.slotsLeft();

                if (files.length > slots) {
                    notify.error({
                        message: _("You can't upload more files than the limit (%(limit)s). Select not more than %(left)s file(s).", { limit: this.state.maxFiles, left: slots }),
                    });

                    return;
                }

                files.forEach((file) => {
                    const maxSize = Number(this.options.maxSize) || 0;

                    if (maxSize && file.size > maxSize) {
                        return notify.error({
                            title: file.name,
                            message: _("The file is too large. The maximum size is %(size)s.", { size: utils.formatFileSize(maxSize) }),
                        });
                    }

                    if (!Selection.isAccepted(file, this.fileInput.attr("accept"))) {
                        return notify.error({
                            title: file.name,
                            message: _("This type of file is not allowed."),
                        });
                    }

                    file.id = generateUUID4();
                    file.fuw_type = TYPE.file;

                    this._registerItem({
                        id: file.id,
                        name: file.name,
                        size: file.size,
                        type: TYPE.file,
                        contentType: file.type,
                        signature: `${file.name}:${file.size}:${file.lastModified}`,
                        file,
                        previewUrl: utils.isImageContentType(file.type)
                            ? URL.createObjectURL(file)
                            : null,
                    });
                });
            },

            _onUrlImport: function (e) {
                if (this._isFileNumLimitReached(e)) {
                    return;
                }

                const fileUrl = this.urlInput.val().trim();

                if (fileUrl.length && this.urlInput.isValid()) {
                    this.urlInput.val("");
                    this._registerItem({
                        id: generateUUID4(),
                        name: fileUrl,
                        size: 0,
                        type: TYPE.url,
                    });
                } else {
                    this.urlInput.focus();
                    this.urlInput.get(0).reportValidity();
                }
            },

            /**
             * Add a not yet uploaded file to the selection and show it.
             *
             * @param {Object} item - Selection item
             * @returns {Boolean} - whether the item was added
             */
            _registerItem: function (item) {
                this._replaceCurrentFile(item);

                if (!this._addFileItem(item)) {
                    this._revokePreview(item);

                    return false;
                }

                this._disableUrlWindow();
                this._disableMediaWindow();

                this._toggleSelectedFilesButton();
                this._openSelectionWindow();

                // a single file doesn't need a review: upload it right away
                if (this.state.single) {
                    this._uploadFile(item.id);
                }

                return true;
            },

            /**
             * Single file mode: the new item takes the place of the current one.
             * Nothing is touched if the item is a duplicate and will be rejected.
             *
             * @param {Object} item - Selection item that is going to be added
             */
            _replaceCurrentFile: function (item) {
                if (!this.state.single || this.state.isDuplicate(item)) {
                    return;
                }

                this.state.clear().forEach((removed) => {
                    this._revokePreview(removed);
                    this._getFileItemById(removed.id).remove();
                });

                this._updateFileIdsInput();
            },

            /**
             * Add an item to the state and to the list of selected files
             *
             * @param {Object} item - Selection item
             * @returns {Boolean} - whether the item was added
             */
            _addFileItem: function (item) {
                const stored = this.state.add(item);

                if (!stored) {
                    notify.error({
                        title: item.name,
                        message: _("File has already been selected."),
                    });

                    return false;
                }

                this.selectedFilesContainer.append(
                    $(views.selectedItem(stored, this.viewContext))
                );

                return true;
            },

            _revokePreview: function (item) {
                if (item && item.previewUrl) {
                    URL.revokeObjectURL(item.previewUrl);
                    item.previewUrl = null;
                }
            },

            _getFileItemById: function (fileId) {
                return this.el
                    .find(this.const.selectedFileItem)
                    .filter(
                        (_i, el) =>
                            $(el).attr(this.const.attrFileId) === String(fileId)
                    );
            },

            _onRemoveSelectedFile: function (e) {
                const fileEl = $(e.target).closest(this.const.selectedFileItem);
                const removed = this.state.remove(
                    fileEl.attr(this.const.attrFileId)
                );

                // files that are being uploaded cannot be removed
                if (!removed) {
                    return;
                }

                this._revokePreview(removed);
                fileEl.remove();

                this._toggleFileSelectionWindow(this.state.count() > 0);
                this._toggleSelectedFilesButton();

                // the button that was pressed is gone together with the item
                if (this.state.count() > 0) {
                    this.closeSelectedFilesBtn.get(0).focus();
                } else {
                    this._focusCurrentWindow();
                }

                // we want to update the file ids input only if the file was
                // uploaded, otherwise we wouldn't save it in a file ids input
                if (removed.uploaded) {
                    this._updateFileIdsInput();
                }
            },

            _onDiscardSelectedFiles: function (e) {
                this.state.discardUnsaved().forEach((item) => {
                    this._revokePreview(item);
                    this._getFileItemById(item.id).remove();
                });

                if (this.state.count() === 0) {
                    this._onCloseSelectedFiles();
                }

                this._toggleSelectedFilesButton();
            },

            /**
             * Prevent silent loss of the files that were not uploaded.
             *
             * @param {Event} e - submit event
             */
            _onFormSubmit: function (e) {
                if (!this.state.unsaved().length) {
                    return;
                }

                e.preventDefault();
                e.stopImmediatePropagation();

                notify.warning({
                    title: _("Some files are not uploaded"),
                    message: _(
                        "Upload or remove the selected files before saving the form."
                    ),
                });
            },

            /**
             * Update the field value and the counter on the upload button.
             *
             * We are doing it on:
             *  - selecting a file from media gallery
             *  - removing a selected file
             *  - uploading a file
             */
            _updateFileIdsInput: function () {
                this.fileIdsInput.val(this.state.ids().join(","));
                this._updateUploadedFilesCounter();
            },

            _updateUploadedFilesCounter: function () {
                const count = Selection.parseIds(this.fileIdsInput.val()).length;

                this.uploadedFilesCounter.toggleEl(count);
                this.uploadedFilesCounter.text(count);
            },

            /**
             * Recreate selected files from the field value on script init
             */
            _recreateSelectedFiles: function () {
                const ids = Selection.parseIds(this.fileIdsInput.val());

                this.state.startRestore(ids);
                this._toggleSelectedFilesButton();

                ids.forEach((fileId) => {
                    this.api.showFile(fileId).then(
                        (file) => {
                            // replaced by a new file while it was loading
                            if (!this.state.restoring.has(String(fileId))) {
                                return;
                            }

                            this.state.finishRestore(fileId);

                            this._addFileItem({
                                id: file.id,
                                name: file.name,
                                size: file.size,
                                type: TYPE.file,
                                uploaded: true,
                                contentType: file.content_type,
                            });
                            this._toggleSelectedFilesButton();
                        },
                        (error) => {
                            // Errors other than "not found"(auth, network) do
                            // not mean that the file is gone, so the ID stays
                            // in the value and nothing is removed.
                            if (error.notFound) {
                                this._removeMissingFile(fileId);
                                notify.error({
                                    message: _("File with id %(id)s was not found.", { id: fileId }),
                                });
                            } else {
                                notify.error({
                                    message: _("File with id %(id)s cannot be loaded.", { id: fileId }),
                                });
                            }
                        }
                    );
                });
            },

            /**
             * If the file was removed from the server, we need to remove it from
             * the field value and the selected files list.
             *
             * This shouldn't be a really common situation, but it can happen if
             * the file was removed from the server by an admin. Or we're syndicating
             * the data from another CKAN instance and the file with the same id
             * doesn't exist for an obvious reason.
             *
             * @param {String} fileId - file id
             */
            _removeMissingFile: function (fileId) {
                this.state.finishRestore(fileId);
                this._updateFileIdsInput();
                this._toggleSelectedFilesButton();
            },
        };
    };
})();
