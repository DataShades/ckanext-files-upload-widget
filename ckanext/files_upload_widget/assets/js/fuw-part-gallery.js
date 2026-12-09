/**
 * The media gallery: loading, searching and picking previously uploaded files.
 *
 * Methods of the `file-upload-widget` CKAN module. They are mixed into the module by
 * file-upload-widget.js, so `this` is the module instance.
 */
(function () {
    "use strict";

    const { views, TYPE, notify } = window.fuw;

    window.fuw.parts = window.fuw.parts || {};

    window.fuw.parts.gallery = function ($, _) {
        return {
            /**
             * Load the files for the gallery if we haven't done it yet or if
             * they are outdated.
             */
            _ensureGalleryLoaded: function () {
                if (this.options.disableMedia || !this.galleryStale) {
                    return;
                }

                this.galleryStale = false;

                this.api.scanFiles().then(
                    (files) => this._renderGallery(files),
                    (error) => {
                        // let the next opening try again
                        this.galleryStale = true;

                        notify.error({
                            message:
                                error.message ||
                                _("Cannot load the list of files."),
                        });
                    }
                );
            },

            _renderGallery: function (files) {
                this.mediaFilesContainer.toggleEl(files.length);
                this.mediaFilesEmptyContainer.toggleEl(files.length === 0);
                this._announceGalleryResults(files.length);

                this.mediaFilesContainer.empty();

                files.forEach((file) => {
                    this.mediaFilesContainer.append(
                        $(views.mediaItem(file, this.options.instanceId, this.viewContext))
                    );
                });

                // keep the filter the user have typed
                if (this.fileSearchInput.val()) {
                    this._onFileSearch();
                }
            },

            /**
             * Hide files that don't match the search query and highlight the
             * matching part of the name. If there are no visible files show
             * empty state message.
             *
             * @param {Event} e
             */
            _onFileSearch: function (e) {
                const search = this.fileSearchInput.val().trim().toLowerCase();
                let isEmpty = true;

                this.mediaWindow
                    .find(this.const.mediaFileItem)
                    .each((_i, element) => {
                        const name = $(element).attr(this.const.attrFileName) || "";

                        if (search && name.toLowerCase().indexOf(search) === -1) {
                            $(element).hideEl();

                            return;
                        }

                        $(element).showEl();
                        isEmpty = false;

                        $(element)
                            .find("label span.file-name")
                            .html(views.highlightedName(name, search));
                    });

                this.mediaFilesEmptyContainer.toggleEl(isEmpty);
                this.mediaFilesContainer.toggleEl(!isEmpty);
                this._announceGalleryResults(
                    isEmpty
                        ? 0
                        : this.mediaWindow
                              .find(this.const.mediaFileItem)
                              .not(".hidden").length
                );
            },

            _announceGalleryResults: function (count) {
                this._announce(
                    count
                        ? _("Files found: %(count)s", { count })
                        : _("No files found")
                );
            },

            _countSelectedMediaFiles: function () {
                return this.el.find(`${this.const.mediaFileItem} input:checked`)
                    .length;
            },

            _onMediaFileCheck: function (e) {
                // a single file: choosing another one moves the choice
                if (this.state.single && e.target.checked) {
                    this.el
                        .find(`${this.const.mediaFileItem} input:checked`)
                        .not(e.target)
                        .prop("checked", false);
                }

                if (this._countSelectedMediaFiles() > this.state.slotsLeft()) {
                    $(e.target).prop("checked", false);

                    this._showLimitError();
                }

                this._updateMediaSelection();
            },

            _updateMediaSelection: function () {
                const selected = this._countSelectedMediaFiles();

                this.mediaSelectBtn.find("span").text(selected);
                this.mediaWindowFooter.toggleEl(!!selected);
            },

            _onMediaFilesSelected: function (e) {
                const selectedFiles = this.el.find(
                    `${this.const.mediaFileItem} input:checked`
                );

                // do extra check in case if someone smart will try to bypass the limit
                if (selectedFiles.length > this.state.slotsLeft()) {
                    return this._showLimitError();
                }

                selectedFiles.each((_i, element) => {
                    const fileItem = $(element).closest("li");
                    const item = {
                        id: fileItem.attr(this.const.attrFileId),
                        name: fileItem.attr(this.const.attrFileName),
                        size: fileItem.attr(this.const.attrFileSize),
                        type: TYPE.media,
                        uploaded: true,
                        contentType: fileItem.attr(this.const.attrContentType),
                    };

                    this._replaceCurrentFile(item);
                    this._addFileItem(item);
                });

                selectedFiles.prop("checked", false);
                this._updateMediaSelection();

                this._disableUrlWindow();
                this._disableMediaWindow();

                this._updateFileIdsInput();
                this._toggleSelectedFilesButton();

                if (this.state.single) {
                    this._finishSingle();
                } else {
                    this._openSelectionWindow();
                }
            },

            _onCancelMediaFileSelect: function (e) {
                this.el
                    .find(`${this.const.mediaFileItem} input:checked`)
                    .prop("checked", false);
                this._updateMediaSelection();
            },
        };
    };
})();
