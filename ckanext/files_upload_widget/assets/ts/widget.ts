/**
 * The `file-upload-widget` CKAN module: options, finding the elements and
 * binding the events. The behaviour is implemented by the parts that are mixed
 * in (part-*.ts), on top of the state (state.ts), the templates (views.ts) and
 * the API client (api.ts).
 *
 * A part is a class whose methods declare `this: Widget`. The classes are
 * never instantiated: their methods are copied into the properties of the
 * module, so `this` is the module instance, and `Widget` describes all of it.
 */
import { Api } from "./api";
import { hide } from "./dom";
import { _, setTranslate } from "./i18n";
import * as notify from "./notify";
import { GalleryPart } from "./part-gallery";
import { NavigationPart } from "./part-navigation";
import { ReorderPart, type ReorderDrag } from "./part-reorder";
import { SelectionPart } from "./part-selection";
import { UploadPart } from "./part-upload";
import { TaskQueue } from "./queue";
import { Selection } from "./state";
import { TYPE, type Sandbox } from "./types";
import { fmt } from "./utils";
import type { ViewContext } from "./views";

const CONST = {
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
    reorderHandle: ".fuw-selected-files--handle",

    attrFileName: "fuw-file-name",
    attrFileId: "fuw-file-id",
    attrFileSize: "fuw-file-size",
    attrFileUploaded: "fuw-file-uploaded",
    attrFileUploading: "fuw-file-uploading",
    attrContentType: "fuw-file-content-type",

    type: TYPE,
} as const;

const OPTIONS = {
    instanceId: null as string | null,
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
    // starts a multipart upload in the storage of the widget
    multipartAction: "file_widget_multipart_start",
    // bytes, files of this size and bigger are uploaded in parts. Set by the
    // template: 0 when the storage doesn't support multipart uploads
    multipartThreshold: 0,
    // files that are uploaded at the same time, 0 means no limit
    uploadConcurrency: 3,
    // attempts after a failed request(not after a refusal of the API)
    uploadRetries: 3,
    // ms before the first retry, doubled for every next one
    retryDelay: 1000,
};

/** What CKAN puts on every module instance */
interface ModuleInstance {
    el: JQuery;
    sandbox: Sandbox;
    options: typeof OPTIONS;
    const: typeof CONST;
}

/** Elements of the widget, see `_findElements` */
interface Elements {
    modalEl: JQuery;
    statusEl: JQuery;
    /** The window that is covered by the list of selected files */
    baseContent: JQuery;
    fileInputBtn: JQuery;
    urlInputBtn: JQuery;
    mediaInputBtn: JQuery;
    mainWindow: JQuery;
    urlWindow: JQuery;
    mediaWindow: JQuery;
    mediaWindowFooter: JQuery;
    selectionWindow: JQuery;
    fileIdsInput: JQuery<HTMLInputElement>;
    fileSearchInput: JQuery<HTMLInputElement>;
    mediaSelectBtn: JQuery;
    cancelFileSelectBtn: JQuery;
    dropZoneArea: JQuery;
    fileInput: JQuery<HTMLInputElement>;
    urlInput: JQuery<HTMLInputElement>;
    selectedFilesContainer: JQuery;
    urlImportBtn: JQuery;
    mediaFilesContainer: JQuery;
    mediaFilesEmptyContainer: JQuery;
    mediaMoreBtn: JQuery;
    uploadedFilesCounter: JQuery;
    cancelBtn: JQuery;
    discardBtn: JQuery;
    closeSelectedFilesBtn: JQuery;
    openSelectedFilesBtn: JQuery;
    uploadAllSelectedBtn: JQuery;
}

/** Fields that `initialize` sets */
interface Fields {
    state: Selection;
    api: Api;
    viewContext: ViewContext;
    /** Progress elements of the files that are being uploaded: id -> element */
    progress: Record<string, HTMLProgressElement>;
    /** Uploads that are running or waiting for their turn: id -> how to cancel it */
    uploads: Record<string, AbortController>;
    uploadQueue: TaskQueue;
    /** The gallery is loaded when it's opened for the first time and again after every upload. */
    galleryStale: boolean;
    galleryQuery: string;
    galleryLoaded: number;
    /** Number of the latest gallery request, see _loadGallery */
    galleryRequest: number;
    searchTimer: ReturnType<typeof setTimeout> | undefined;
    /** Where the focus goes back when the current window is closed */
    _returnFocusTo: JQuery | null;
    /** The selected file that is being dragged to a new position */
    reorderDrag: ReorderDrag | null;
}

export interface Widget
    extends ModuleInstance, Elements, Fields, Core, NavigationPart, SelectionPart, UploadPart, GalleryPart, ReorderPart {}

/**
 * A method used as a callback. `initialize` binds every method to the instance
 * with `$.proxyAll`, so whoever calls it, `this` is the widget.
 */
type Bound<F> = F extends (this: Widget, ...args: infer A) => infer R ? (...args: A) => R : never;

const bound = <F>(method: F): Bound<F> => method as unknown as Bound<F>;

// The document-level drop guard must be bound once, no matter how many
// widgets are on the page.
let bodyDropGuardBound = false;

class Core {
    initialize(this: Widget): void {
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

        this.progress = {};
        this.uploads = {};
        this.uploadQueue = new TaskQueue(Number(this.options.uploadConcurrency) || 0);
        this.galleryStale = true;
        this.galleryQuery = "";
        this.galleryLoaded = 0;
        this.galleryRequest = 0;
        this.searchTimer = undefined;
        this._returnFocusTo = null;
        this.reorderDrag = null;

        this._findElements();
        this._bindEvents();
        this._bindStatus();

        if (this.options.disableUrl) {
            hide(this.urlInputBtn).off();
            this.urlWindow.empty();
        }

        if (this.options.disableMedia) {
            hide(this.mediaInputBtn).off();
            this.mediaWindow.empty();
        }

        this._recreateSelectedFiles();
        this._updateUploadedFilesCounter();
    }

    teardown(this: Widget): void {
        // `initialize` gave up: nothing was set up
        if (!this.state) {
            return;
        }

        this._abortUploads();
        this.state.items.forEach((item) => {
            this._revokePreview(item);
            this._discardIncompleteUpload(item);
        });
        this.el.off("paste", bound(this._onPaste));
        this.el.off("focusin", bound(this._bindStatus));
        this.el.closest("form").off("submit", bound(this._onFormSubmit));
        $(document).off(this._reorderNamespace());
    }

    _bindStatus(this: Widget): void {
        notify.bindRegion(this.statusEl.get(0));
    }

    _findElements(this: Widget): void {
        const find = (selector: string) => this.el.find(selector);
        const c = this.const;

        this.modalEl = find(c.modal);
        this.statusEl = find(c.status);
        this.baseContent = this.modalEl.find(".modal-content").not(c.selectedBlock);
        this.fileInputBtn = find(c.fileInputButton);
        this.urlInputBtn = find(c.urlInputButton);
        this.mediaInputBtn = find(c.mediaInputButton);

        this.mainWindow = find(c.mainWindowBlock);
        this.urlWindow = find(c.urlInputBlock);
        this.mediaWindow = find(c.mediaInputBlock);
        this.mediaWindowFooter = find(c.mediaWindowFooter);
        this.selectionWindow = find(c.selectedBlock);

        this.fileIdsInput = find(".fuw-value-input") as JQuery<HTMLInputElement>;
        this.fileSearchInput = find(".fuw-media-input--search") as JQuery<HTMLInputElement>;
        this.mediaSelectBtn = find(c.mediaSelectBtn);
        this.cancelFileSelectBtn = find(".btn-cancel-file-select");
        this.dropZoneArea = find(c.dropZone);
        this.fileInput = find('input[type="file"]') as JQuery<HTMLInputElement>;
        this.urlInput = this.urlWindow.find("input") as JQuery<HTMLInputElement>;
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
    }

    _bindEvents(this: Widget): void {
        this.fileInputBtn.on("click", bound(this._onFileInputTriggered));
        this.modalEl.on("keydown", bound(this._onModalKeydown));
        // Bootstrap 5 fires native events, 3 fires jQuery ones
        this.modalEl.get(0)?.addEventListener("shown.bs.modal", bound(this._onModalShown));
        this.modalEl.on("shown.bs.modal", bound(this._onModalShown));
        // route toasts to the live region of the widget the user works with
        this.el.on("focusin", bound(this._bindStatus));
        this.urlInputBtn.on("click", bound(this._onUrlInputTriggered));
        this.cancelBtn.on("click", bound(this._onCancelAction));
        this.fileSearchInput.on("input", bound(this._onFileSearch));
        this.mediaMoreBtn.on("click", bound(this._onLoadMoreFiles));
        this.urlImportBtn.on("click", bound(this._onUrlImport));

        // Enter inside of the widget's inputs must not submit the
        // surrounding CKAN form.
        this.urlInput.on("keydown", bound(this._onUrlKeydown));
        this.fileSearchInput.on("keydown", bound(this._onSearchKeydown));

        this.mediaInputBtn.on("click", bound(this._onMediaInputTriggered));
        this.mediaSelectBtn.on("click", bound(this._onMediaFilesSelected));
        this.cancelFileSelectBtn.on("click", bound(this._onCancelMediaFileSelect));

        this.discardBtn.on("click", bound(this._onDiscardSelectedFiles));
        this.uploadAllSelectedBtn.on("click", bound(this._onUploadAllSelectedFiles));
        this.closeSelectedFilesBtn.on("click", bound(this._onCloseSelectedFiles));
        this.fileInput.on("change", bound(this._onFileSelected));
        this.openSelectedFilesBtn.on("click", bound(this._onOpenSelectedFiles));

        // Do not let the form be submitted with the files that
        // were selected, but never made it to the field value.
        this.el.closest("form").on("submit", bound(this._onFormSubmit));

        // Bind events on non existing elements
        this.selectionWindow.on("click", ".file-tile--file-remove", bound(this._onRemoveSelectedFile));
        this.selectionWindow.on("click", ".file-tile--file-upload", bound(this._onUploadSelectedFile));
        this.selectionWindow.on("click", ".file-tile--file-cancel", bound(this._onCancelUpload));
        this.selectionWindow.on("pointerdown", this.const.reorderHandle, bound(this._onReorderStart));
        this.selectionWindow.on("keydown", this.const.reorderHandle, bound(this._onReorderKeydown));
        this.mediaFilesContainer.on("change", "li.files--file-item input", bound(this._onMediaFileCheck));

        // Paste events bubble from the focused element of the modal
        this.el.on("paste", bound(this._onPaste));

        // Dropzone events
        this.dropZoneArea.on("drop", bound(this._onDropFile));
        this.dropZoneArea.on("dragenter dragover dragleave drop", bound(this._preventDropDefaults));
        this.dropZoneArea.on("dragenter dragover", bound(this._highlightDropZone));
        this.dropZoneArea.on("dragleave drop", bound(this._unhighlightDropZone));

        if (!bodyDropGuardBound) {
            bodyDropGuardBound = true;

            ["dragenter", "dragover", "dragleave", "drop"].forEach((name) =>
                document.body.addEventListener(name, (e) => e.preventDefault()),
            );
        }
    }
}

const PARTS = [Core, NavigationPart, SelectionPart, UploadPart, GalleryPart, ReorderPart];

/** Methods of all the parts, refusing a name that is defined twice */
function collectMethods(): Record<string, unknown> {
    const methods: Record<string, unknown> = {};

    PARTS.forEach((part) => {
        Object.getOwnPropertyNames(part.prototype)
            .filter((name) => name !== "constructor")
            .forEach((name) => {
                if (name in methods) {
                    throw new Error(`file-upload-widget: ${name} is defined twice`);
                }

                methods[name] = (part.prototype as unknown as Record<string, unknown>)[name];
            });
    });

    return methods;
}

// The second argument of a module factory is the deprecated Jed `translate`,
// which returns an object, not a string. `ckan.i18n._` returns a string.
window.ckan.module("file-upload-widget", (_$, translate, i18n) => {
    setTranslate((text, params) => {
        if (i18n && typeof i18n._ === "function") {
            return i18n._(text, params);
        }

        const translated = translate(text);

        return fmt(
            typeof translated === "object" && typeof translated.fetch === "function"
                ? translated.fetch()
                : String(translated),
            params,
        );
    });

    return {
        const: CONST,
        options: { ...OPTIONS },
        ...collectMethods(),
    };
});
