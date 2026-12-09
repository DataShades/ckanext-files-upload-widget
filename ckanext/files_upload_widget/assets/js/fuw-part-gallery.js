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
             * Load the first page of the gallery if we haven't done it yet or
             * if it's outdated.
             */
            _ensureGalleryLoaded: function () {
                if (this.options.disableMedia || !this.galleryStale) {
                    return;
                }

                this.galleryStale = false;
                this._loadGallery(false);
            },

            /**
             * Request a page of files matching the current query. A response
             * that is not the latest one is dropped, so a slow answer to an
             * old query cannot overwrite the newer results.
             *
             * @param {Boolean} append - add the next page to the list
             *   instead of replacing it with the first one
             */
            _loadGallery: function (append) {
                const token = ++this.galleryRequest;
                const query = this.galleryQuery;

                this.mediaMoreBtn.prop("disabled", true);

                this.api
                    .scanFiles({
                        q: query,
                        start: append ? this.galleryLoaded : 0,
                        rows: this.options.galleryPageSize,
                    })
                    .then(
                        (result) => {
                            if (token === this.galleryRequest) {
                                this._renderGallery(result, append, query);
                            }
                        },
                        (error) => {
                            if (token !== this.galleryRequest) {
                                return;
                            }

                            // let the next opening try again
                            this.galleryStale = true;
                            this.mediaMoreBtn.prop("disabled", false);

                            notify.error({
                                message:
                                    error.message ||
                                    _("Cannot load the list of files."),
                            });
                        }
                    );
            },

            _renderGallery: function (result, append, query) {
                const files = result.results;

                if (!append) {
                    this.mediaFilesContainer.empty();
                    this.galleryLoaded = 0;
                    // the checked files are gone together with the old list
                    this._updateMediaSelection();
                }

                files.forEach((file) => {
                    const item = $(
                        views.mediaItem(file, this.options.instanceId, this.viewContext)
                    );

                    if (query) {
                        item.find("label span.file-name").html(
                            views.highlightedName(file.name, query)
                        );
                    }

                    this.mediaFilesContainer.append(item);
                });

                this.galleryLoaded += files.length;

                const isEmpty = this.galleryLoaded === 0;

                this.mediaFilesContainer.toggleEl(!isEmpty);
                this.mediaFilesEmptyContainer.toggleEl(isEmpty);
                this.mediaMoreBtn.prop("disabled", false);
                this.mediaMoreBtn.toggleEl(this.galleryLoaded < result.count);
                this._announceGalleryResults(result.count);
            },

            _onLoadMoreFiles: function (e) {
                this._loadGallery(true);
            },

            /**
             * Search on the server, after the user stops typing.
             *
             * @param {Event} e
             */
            _onFileSearch: function (e) {
                clearTimeout(this.searchTimer);

                this.searchTimer = setTimeout(() => {
                    const query = this.fileSearchInput.val().trim();

                    if (query === this.galleryQuery) {
                        return;
                    }

                    this.galleryQuery = query;
                    this.galleryStale = false;
                    this._loadGallery(false);
                }, this.options.searchDelay);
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
