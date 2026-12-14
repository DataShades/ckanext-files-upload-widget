/**
 * Uploading selected files through the ckanext-files adapters: a few at a
 * time, with progress, retries of the failed requests, cancelling, and
 * resumable multipart uploads of the big files.
 *
 * Methods of the `file-upload-widget` CKAN module, see widget.ts.
 */
import { harden, type HardAdapter } from "./adapters";
import { show, toggle } from "./dom";
import { _ } from "./i18n";
import * as notify from "./notify";
import { wait } from "./queue";
import { isAbort, transfer, UploadError } from "./transfer";
import { TYPE, type FileDetails, type Item, type TrackedFile } from "./types";
import { formatFileSize, formatReason, isImageContentType } from "./utils";
import * as views from "./views";
import type { Widget } from "./widget";

export class UploadPart {
    _onUploadSelectedFile(this: Widget, e: JQuery.ClickEvent): void {
        const id = $(e.target).closest(this.const.selectedFileItem).attr(this.const.attrFileId);

        if (id) {
            this._uploadFile(id);
        }
    }

    /** Queue every file that is not uploaded. Only a few of them go at once. */
    _onUploadAllSelectedFiles(this: Widget): void {
        this.state.unsaved().forEach((item) => this._uploadFile(item.id));
    }

    _onCancelUpload(this: Widget, e: JQuery.ClickEvent): void {
        const id = $(e.target).closest(this.const.selectedFileItem).attr(this.const.attrFileId);

        if (id) {
            this._cancelUpload(id);
        }
    }

    /**
     * Queue an upload of the item. Does nothing if it's already uploaded, or
     * is being uploaded or waits for its turn.
     */
    _uploadFile(this: Widget, fileId: string): void {
        const item = this.state.find(fileId);

        if (!item || item.uploaded || item.uploading) {
            return;
        }

        let file: TrackedFile | null = item.file;

        if (item.type === TYPE.url) {
            // use url both as a content and file name
            file = new File([item.name], item.name, { type: "text/plain" });
            file.fuw_type = TYPE.url;
            file.id = item.id;
        }

        if (!file) {
            return notify.error({
                title: item.name,
                message: _("The file is not available anymore. Select it again."),
            });
        }

        const controller = new AbortController();
        const upload = file;

        this.state.setUploading(item.id, true);
        this.uploads[item.id] = controller;
        this._toggleUploadControls(item.id, true);

        const bar = $(views.progress(item, this.viewContext)).get(0) as HTMLProgressElement;

        this._getFileItemById(item.id).find(this.const.fileProgressContainer).append(bar);
        this.progress[item.id] = bar;
        this._setUploadStatus(item.id, _("Waiting…"));

        this.uploadQueue.add(item.id, () => this._runUpload(item, upload, controller.signal));
    }

    /**
     * Upload the file, try again after a failed request. Waits longer after
     * every failure. Validation errors are not retried: the answer won't change.
     */
    async _runUpload(this: Widget, item: Item, file: TrackedFile, signal: AbortSignal): Promise<void> {
        const id = item.id;

        for (let attempt = 0; ; attempt++) {
            this._setUploadStatus(id, "");
            this._onUploadProgress(id, 0, 1);

            try {
                const result = await this._transfer(item, file, signal);

                if (!signal.aborted) {
                    this._onFinishUpload(id, result);
                }

                return;
            } catch (err) {
                if (signal.aborted || isAbort(err)) {
                    return;
                }

                const error = err instanceof UploadError ? err : new UploadError(String(err), true);

                if (!error.retryable || attempt >= this.options.uploadRetries) {
                    this._onFailUpload(item, error);

                    return;
                }

                const delay = this.options.retryDelay * 2 ** attempt;

                this._setUploadStatus(id, _("Retrying in %(seconds)s s…", { seconds: Math.ceil(delay / 1000) }));

                try {
                    await wait(delay, signal);
                } catch {
                    return;
                }
            }
        }
    }

    /** One attempt. A big file goes in parts and continues where the previous attempt stopped. */
    _transfer(this: Widget, item: Item, file: TrackedFile, signal: AbortSignal): Promise<FileDetails> {
        const multipart = item.type !== TYPE.url && this._usesMultipart(file);

        return transfer(this._makeAdapter(item.type === TYPE.url ? "url" : multipart ? "multipart" : "file"), file, {
            signal,
            resumeId: multipart ? item.uploadId : null,
            onProgress: (loaded, total) => this._onUploadProgress(item.id, loaded, total),
            onUploadId: (uploadId) => {
                item.uploadId = uploadId;
            },
        });
    }

    /**
     * Big files are uploaded in parts, if the storage supports it. The
     * template tells the threshold, 0 when the storage can't do it.
     */
    _usesMultipart(this: Widget, file: File): boolean {
        const threshold = Number(this.options.multipartThreshold) || 0;

        return threshold > 0 && file.size >= threshold && !!this.sandbox.files.adapters.Multipart;
    }

    /** A new adapter for every attempt: an adapter keeps the state of its upload. */
    _makeAdapter(this: Widget, kind: "file" | "url" | "multipart"): HardAdapter {
        const { Standard, Multipart } = this.sandbox.files.adapters;

        if (kind === "multipart") {
            return new (harden(Multipart!))({ uploadAction: this.options.multipartAction });
        }

        return new (harden(Standard!))({
            uploadAction: kind === "url" ? this.options.uploadLinkAction : this.options.uploadAction,
        });
    }

    /** Stop the upload of the item, or take it out of the queue. The file stays selected. */
    _cancelUpload(this: Widget, fileId: string): void {
        const controller = this.uploads[fileId];
        const item = this.state.find(fileId);

        if (!controller || !item) {
            return;
        }

        controller.abort();
        this.uploadQueue.remove(fileId);
        this._endUpload(fileId);
        this._discardIncompleteUpload(item);

        notify.announce(_("The upload of %(name)s is canceled.", { name: item.name }));
    }

    /** The part of a multipart upload that is already on the server is not needed anymore. */
    _discardIncompleteUpload(this: Widget, item: Item): void {
        const uploadId = item.uploadId;

        item.uploadId = null;

        if (uploadId) {
            // best effort: if it fails, the incomplete upload stays among the user's files
            this.api.deleteFile(uploadId).catch(() => {});
        }
    }

    _onUploadProgress(this: Widget, fileId: string, loaded: number, total: number): void {
        const bar = this.progress[fileId];

        if (bar && total) {
            bar.value = loaded / total;
        }
    }

    _removeProgress(this: Widget, fileId: string): void {
        const bar = this.progress[fileId];

        if (bar) {
            bar.remove();
            delete this.progress[fileId];
        }
    }

    /** Text next to the file size: waiting for its turn, retrying. */
    _setUploadStatus(this: Widget, fileId: string, text: string): void {
        this._getFileItemById(fileId).find(".fuw-selected-files--file-status").text(text);
    }

    /**
     * While the file is being uploaded only the cancel button is shown. The
     * focus moves with the button that was pressed, if it disappears.
     */
    _toggleUploadControls(this: Widget, fileId: string, uploading: boolean): void {
        const fileItem = this._getFileItemById(fileId);
        const control = fileItem.find(this.const.selectedFileControl);
        const hadFocus = !!document.activeElement && control.has(document.activeElement).length > 0;
        const upload = control.find(".file-tile--file-upload");
        const cancel = control.find(".file-tile--file-cancel");
        const remove = control.find(".file-tile--file-remove");

        fileItem.attr(this.const.attrFileUploading, String(uploading));
        toggle(upload, !uploading);
        toggle(remove, !uploading);
        toggle(cancel, uploading);

        if (hadFocus) {
            (uploading ? cancel : upload.length ? upload : remove).get(0)?.focus();
        }
    }

    /** The upload is over, successful or not: back to the selected file. */
    _endUpload(this: Widget, fileId: string): void {
        delete this.uploads[fileId];
        this._removeProgress(fileId);
        this._setUploadStatus(fileId, "");
        this.state.setUploading(fileId, false);
        this._toggleUploadControls(fileId, false);
    }

    /**
     * The file is uploaded: the pseudo ID is replaced with the real file id,
     * and the gallery must be refreshed on its next opening.
     */
    _onFinishUpload(this: Widget, pseudoId: string, result: FileDetails): void {
        const fileItem = this._getFileItemById(pseudoId);

        this._endUpload(pseudoId);
        this._revokePreview(this.state.find(pseudoId));

        const item = this.state.markUploaded(pseudoId, result);

        if (item) {
            const hadFocus = !!document.activeElement && fileItem.has(document.activeElement).length > 0;

            fileItem
                .attr(this.const.attrFileId, item.id)
                .attr(this.const.attrFileUploaded, "true")
                .attr(this.const.attrFileSize, item.size);
            fileItem.find(".file-tile--file-upload, .file-tile--file-cancel").remove();
            show(fileItem.find(".file-tile--file-remove"));
            fileItem.find(".fuw-selected-files--file-size").text(formatFileSize(item.size));

            if (hadFocus && !fileItem.has(document.activeElement!).length) {
                fileItem.find(".file-tile--file-remove").get(0)?.focus();
            }

            // the local preview is gone together with the local file
            if (isImageContentType(result.content_type)) {
                fileItem.find(".file-tile--file-icon object").attr("data", this.api.downloadUrl(item.id));
            }
        }

        if (item && this.state.single) {
            this._keepOnlyItem(item.id);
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
    }

    /**
     * The upload has failed for good. The file stays selected, the user can
     * try again. After a refusal of the API, the next attempt starts over.
     */
    _onFailUpload(this: Widget, item: Item, error: UploadError): void {
        notify.error({
            title: item.name,
            message: error.retryable
                ? _("The upload has failed. Check the connection and try again.")
                : _("An error occurred while uploading the file."),
        });

        Object.entries(error.reasons).forEach(([key, value]) => {
            if (!key.startsWith("__")) {
                notify.error({ message: `${key}: ${formatReason(value)}` });
            }
        });

        if (!error.retryable) {
            this._discardIncompleteUpload(item);
        }

        this._endUpload(item.id);
    }

    /** Stop everything, the widget is gone. */
    _abortUploads(this: Widget): void {
        Object.values(this.uploads).forEach((controller) => controller.abort());
        this.uploads = {};
        this.uploadQueue.waiting = [];
    }
}
