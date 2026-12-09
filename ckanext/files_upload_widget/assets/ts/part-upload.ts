/**
 * Uploading selected files through the ckanext-files adapters: progress, success
 * and failure.
 *
 * Methods of the `file-upload-widget` CKAN module, see widget.ts.
 */
import { hide, show } from "./dom";
import { _ } from "./i18n";
import * as notify from "./notify";
import { TYPE, type TrackedFile, type UploadEvent } from "./types";
import { formatFileSize, formatReason, isImageContentType } from "./utils";
import * as views from "./views";
import type { Widget } from "./widget";

export class UploadPart {
    _onUploadSelectedFile(this: Widget, e: JQuery.ClickEvent): void {
        const fileItem = $(e.target).closest(this.const.selectedFileItem);
        const id = fileItem.attr(this.const.attrFileId);

        if (id) {
            this._uploadFile(id);
        }
    }

    _onUploadAllSelectedFiles(this: Widget): void {
        this.state.unsaved().forEach((item) => this._uploadFile(item.id));
    }

    /** Upload an item. Does nothing if it's already uploaded or in progress. */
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

        this.state.setUploading(item.id, true);

        const fileItem = this._getFileItemById(item.id);
        const control = fileItem.find(this.const.selectedFileControl);

        fileItem.attr(this.const.attrFileUploading, "true");

        // the button that started the upload disappears, don't lose the focus
        const hadFocus = !!document.activeElement && control.has(document.activeElement).length > 0;

        hide(control);

        if (hadFocus) {
            this.closeSelectedFilesBtn.get(0)?.focus();
        }

        const bar = $(views.progress(item, this.viewContext)).get(0) as HTMLProgressElement;

        fileItem.find(this.const.fileProgressContainer).append(bar);
        this.progress[item.id] = bar;

        (item.type === TYPE.url ? this.urlAdapter : this.fileAdapter).upload(file, {});
    }

    _onUploadProgress(this: Widget, e: UploadEvent): void {
        const bar = this.progress[e.detail.file.id!];

        if (bar && e.detail.total) {
            bar.value = e.detail.loaded / e.detail.total;
        }
    }

    _removeProgress(this: Widget, fileId: string): void {
        const bar = this.progress[fileId];

        if (bar) {
            bar.remove();
            delete this.progress[fileId];
        }
    }

    /**
     * Triggers when the file upload is finished.
     *
     * We have to remove the progress bar and replace the file id with the
     * real file id. And the gallery must be refreshed on its next opening.
     */
    _onFinishUpload(this: Widget, e: UploadEvent): void {
        const pseudoId = e.detail.file.id!;
        const result = e.detail.result;
        const fileItem = this._getFileItemById(pseudoId);

        this._removeProgress(pseudoId);
        this._revokePreview(this.state.find(pseudoId));

        const item = this.state.markUploaded(pseudoId, result);

        if (item) {
            fileItem
                .attr(this.const.attrFileId, item.id)
                .attr(this.const.attrFileUploaded, "true")
                .attr(this.const.attrFileUploading, "false")
                .attr(this.const.attrFileSize, item.size);
            fileItem.find(".file-tile--file-upload").remove();
            show(fileItem.find(this.const.selectedFileControl));
            fileItem.find(".fuw-selected-files--file-size").text(formatFileSize(item.size));

            // the local preview is gone together with the local file
            if (isImageContentType(result.content_type)) {
                fileItem.find(".file-tile--file-icon object").attr("data", this.api.downloadUrl(item.id));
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
    }

    /**
     * Triggers when the file upload fails for some reason.
     *
     * We need to remove the progress bar and show some error message.
     */
    _onFailUpload(this: Widget, e: UploadEvent): void {
        const fileId = e.detail.file.id!;

        notify.error({
            title: e.detail.file.name,
            message: _("An error occurred while uploading the file."),
        });

        Object.entries(e.detail.reasons || {}).forEach(([key, value]) => {
            if (!key.startsWith("__")) {
                notify.error({ message: `${key}: ${formatReason(value)}` });
            }
        });

        this._removeProgress(fileId);
        this.state.setUploading(fileId, false);

        const fileItem = this._getFileItemById(fileId);

        fileItem.attr(this.const.attrFileUploading, "false");
        show(fileItem.find(this.const.selectedFileControl));
    }
}
