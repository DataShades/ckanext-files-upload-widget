/**
 * The `file-upload-widget` CKAN module: options, finding the elements and
 * binding the events. The behaviour is implemented by the parts that are mixed
 * in (fuw-part-*.js), on top of the state (fuw-state.js), the templates
 * (fuw-views.js) and the API client (fuw-api.js).
 */
(function () {
    "use strict";

    const { Selection, Api, TYPE, notify } = window.fuw;

    // The document-level drop guard must be bound once, no matter how many
    // widgets are on the page.
    let bodyDropGuardBound = false;

    $.fn.isValid = function () {
        return this[0].checkValidity();
    };

    /**
     * Default .hide func add display: none to the element. We need to hide
     * the element by adding a class to it.
     */
    $.fn.hideEl = function () {
        this.each((_i, el) => el.classList.add("hidden"));
        return this;
    };

    $.fn.showEl = function () {
        this.each((_i, el) => el.classList.remove("hidden"));
        return this;
    };

    $.fn.toggleEl = function (flag) {
        return flag ? this.showEl() : this.hideEl();
    };

    // The second argument of a module factory is the deprecated Jed `translate`,
    // which returns an object, not a string. `ckan.i18n._` returns a string.
    ckan.module("file-upload-widget", function ($, translate, i18n) {
        // Messages with %(name)s placeholders are called as `_(text, {name: value})`.
        // `ckan.i18n._` formats the text itself and throws if a placeholder
        // has no value, so the values must be passed to it, not applied later.
        const _ = (text, params) => {
            if (i18n && typeof i18n._ === "function") {
                return i18n._(text, params);
            }

            const translated = translate(text);

            return window.fuw.utils.fmt(
                typeof translated.fetch === "function" ? translated.fetch() : String(translated),
                params
            );
        };

        // Methods that implement the behaviour live in fuw-part-*.js
        const methods = {};

        Object.values(window.fuw.parts).forEach((make) => {
            Object.entries(make($, _)).forEach(([name, method]) => {
                if (name in methods) {
                    throw new Error(`file-upload-widget: ${name} is defined twice`);
                }

                methods[name] = method;
            });
        });

        return {
            const: {
                fileInputButton: ".btn-file-input",
                urlInputButton: ".btn-url-input",
                mediaInputButton: ".btn-media-input",
                modal: ".modal",
                status: ".fuw-status",
                mainWindowBlock: ".fuw-main-window",
                urlInputBlock: ".fuw-url-input",
                mediaInputBlock: ".fuw-media-input",
                selectedBlock: ".fuw-selected-files",
                cancelBtn: ".fuw-cancel-btn",
                discardBtn: ".fuw-discard-btn",
                uploadAllSelectedBtn: ".fuw-upload-all-btn",
                closeSelectedFilesBtn: ".fuw-close-selected-btn",
                openSelectedFilesBtn: ".fuw-open-selected-btn",
                mediaSelectBtn: ".fuw-media-select-btn",
                dropZone: ".fuw-main-window__dropzone",
                selectedFiles: ".fuw-selected-files--list",
                mediaFilesContainer: ".fuw-media-input--files",
                mediaFilesEmptyContainer: ".fuw-media-input--empty",
                mediaWindowFooter: ".modal-footer--media",
                selectedFileItem: "li.fuw-selected-file",
                mediaFileItem: "li.files--file-item",
                fileProgressContainer: ".fuw-selected-files--progress",
                uploadedFilesCounter: ".fuw-uploaded-files-counter",
                selectedFileControl: ".fuw-selected-files--file-control",

                attrFileName: "fuw-file-name",
                attrFileId: "fuw-file-id",
                attrFileSize: "fuw-file-size",
                attrFileUploaded: "fuw-file-uploaded",
                attrFileUploading: "fuw-file-uploading",
                attrContentType: "fuw-file-content-type",

                type: TYPE,
            },

            options: {
                instanceId: null,
                // Set from template via h.check_ckan_version; fallback for older snippets
                fileDownloadPath: "/files/download",
                maxFiles: 0,
                // bytes, 0 means no limit on the client side
                maxSize: 0,
                disableUrl: false,
                disableMedia: false,
                // files per request of the gallery
                galleryPageSize: 30,
                // ms to wait after the last keystroke before searching
                searchDelay: 300,
                uploadAction: "file_widget_file_create",
                uploadLinkAction: "file_widget_link_create",
            },

            initialize: function () {
                $.proxyAll(this, /_/);

                if (!this.options.instanceId) {
                    console.error("file-upload-widget: instance ID is required");
                    return;
                }

                this.state = new Selection({ maxFiles: this.options.maxFiles });
                this.el.toggleClass("fuw-single", this.state.single);
                this.api = new Api(this.sandbox.client, {
                    downloadPath: this.options.fileDownloadPath,
                });
                this.viewContext = {
                    t: _,
                    downloadUrl: (id) => this.api.downloadUrl(id),
                };

                // Progress bars of the files that are being uploaded: id -> bar
                this.progressBars = {};
                // The gallery is loaded when it's opened for the first time
                // and again after every upload.
                this.galleryStale = true;
                this.galleryQuery = "";
                this.galleryLoaded = 0;
                // number of the latest gallery request, see _loadGallery
                this.galleryRequest = 0;
                this.searchTimer = null;

                this.fileAdapter = new this.sandbox.files.adapters.Standard({
                    uploadAction: this.options.uploadAction,
                });
                this.urlAdapter = new this.sandbox.files.adapters.Standard({
                    uploadAction: this.options.uploadLinkAction,
                });

                this._findElements();
                this._bindEvents();
                this._bindStatus();

                if (this.options.disableUrl) {
                    this.urlInputBtn.hideEl().off();
                    this.urlWindow.empty();
                }

                if (this.options.disableMedia) {
                    this.mediaInputBtn.hideEl().off();
                    this.mediaWindow.empty();
                }

                this._recreateSelectedFiles();
                this._updateUploadedFilesCounter();
            },

            teardown: function () {
                this.state.items.forEach((item) => this._revokePreview(item));
                this.el.off("paste", this._onPaste);
                this.el.off("focusin", this._bindStatus);
                this.el.closest("form").off("submit", this._onFormSubmit);
            },

            _bindStatus: function () {
                notify.bindRegion(this.statusEl.get(0));
            },

            _findElements: function () {
                const find = (selector) => this.el.find(selector);
                const c = this.const;

                this.modalEl = find(c.modal);
                this.statusEl = find(c.status);
                // the window that is covered by the list of selected files
                this.baseContent = this.modalEl
                    .find(".modal-content")
                    .not(c.selectedBlock);
                this.fileInputBtn = find(c.fileInputButton);
                this.urlInputBtn = find(c.urlInputButton);
                this.mediaInputBtn = find(c.mediaInputButton);

                this.mainWindow = find(c.mainWindowBlock);
                this.urlWindow = find(c.urlInputBlock);
                this.mediaWindow = find(c.mediaInputBlock);
                this.mediaWindowFooter = find(c.mediaWindowFooter);
                this.selectionWindow = find(c.selectedBlock);

                this.fileIdsInput = find(".fuw-value-input");
                this.fileSearchInput = find(".fuw-media-input--search");
                this.mediaSelectBtn = find(c.mediaSelectBtn);
                this.cancelFileSelectBtn = find(".btn-cancel-file-select");
                this.dropZoneArea = find(c.dropZone);
                this.fileInput = find('input[type="file"]');
                this.urlInput = this.urlWindow.find("input");
                this.selectedFilesContainer = find(c.selectedFiles);
                this.urlImportBtn = this.urlWindow.find(".btn-url-import");
                this.mediaFilesContainer = find(c.mediaFilesContainer);
                this.mediaFilesEmptyContainer = find(c.mediaFilesEmptyContainer);
                this.mediaMoreBtn = find(".fuw-media-input--more");
                this.uploadedFilesCounter = find(c.uploadedFilesCounter);

                this.cancelBtn = find(c.cancelBtn);
                this.discardBtn = find(c.discardBtn);
                this.closeSelectedFilesBtn = find(c.closeSelectedFilesBtn);
                this.openSelectedFilesBtn = find(c.openSelectedFilesBtn);
                this.uploadAllSelectedBtn = find(c.uploadAllSelectedBtn);
            },

            _bindEvents: function () {
                this.fileInputBtn.on("click", this._onFileInputTriggered);
                this.modalEl.on("keydown", this._onModalKeydown);
                // Bootstrap 5 fires native events, 3 fires jQuery ones
                this.modalEl.get(0).addEventListener("shown.bs.modal", this._onModalShown);
                this.modalEl.on("shown.bs.modal", this._onModalShown);
                // route toasts to the live region of the widget the user works with
                this.el.on("focusin", this._bindStatus);
                this.urlInputBtn.on("click", this._onUrlInputTriggered);
                this.cancelBtn.on("click", this._onCancelAction);
                this.fileSearchInput.on("input", this._onFileSearch);
                this.mediaMoreBtn.on("click", this._onLoadMoreFiles);
                this.urlImportBtn.on("click", this._onUrlImport);

                // Enter inside of the widget's inputs must not submit the
                // surrounding CKAN form.
                this.urlInput.on("keydown", this._onUrlKeydown);
                this.fileSearchInput.on("keydown", this._onSearchKeydown);

                this.mediaInputBtn.on("click", this._onMediaInputTriggered);
                this.mediaSelectBtn.on("click", this._onMediaFilesSelected);
                this.cancelFileSelectBtn.on("click", this._onCancelMediaFileSelect);

                this.discardBtn.on("click", this._onDiscardSelectedFiles);
                this.uploadAllSelectedBtn.on("click", this._onUploadAllSelectedFiles);
                this.closeSelectedFilesBtn.on("click", this._onCloseSelectedFiles);
                this.fileInput.on("change", this._onFileSelected);
                this.openSelectedFilesBtn.on("click", this._onOpenSelectedFiles);

                [this.fileAdapter, this.urlAdapter].forEach((adapter) => {
                    adapter.addEventListener("progress", this._onUploadProgress);
                    adapter.addEventListener("finish", this._onFinishUpload);
                    adapter.addEventListener("fail", this._onFailUpload);
                });

                // Do not let the form be submitted with the files that
                // were selected, but never made it to the field value.
                this.el.closest("form").on("submit", this._onFormSubmit);

                // Bind events on non existing elements
                this.selectionWindow.on(
                    "click",
                    ".file-tile--file-remove",
                    this._onRemoveSelectedFile
                );
                this.selectionWindow.on(
                    "click",
                    ".file-tile--file-upload",
                    this._onUploadSelectedFile
                );
                this.mediaFilesContainer.on(
                    "change",
                    "li.files--file-item input",
                    this._onMediaFileCheck
                );

                // Paste events bubble from the focused element of the modal
                this.el.on("paste", this._onPaste);

                // Dropzone events
                this.dropZoneArea.on("drop", this._onDropFile);
                ["dragenter", "dragover", "dragleave", "drop"].forEach((name) =>
                    this.dropZoneArea.on(name, this._preventDropDefaults)
                );
                ["dragenter", "dragover"].forEach((name) =>
                    this.dropZoneArea.on(name, this._highlightDropZone)
                );
                ["dragleave", "drop"].forEach((name) =>
                    this.dropZoneArea.on(name, this._unhighlightDropZone)
                );

                if (!bodyDropGuardBound) {
                    bodyDropGuardBound = true;

                    ["dragenter", "dragover", "dragleave", "drop"].forEach(
                        (name) =>
                            document.body.addEventListener(name, (e) =>
                                e.preventDefault()
                            )
                    );
                }
            },

            ...methods,
        };
    });
})();
