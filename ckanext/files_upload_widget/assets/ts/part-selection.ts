/**
 * The files the user has selected: adding local files and URLs, the list of selected
 * files, the field value, restoring the saved value and protecting from an
 * accidental form submission.
 *
 * Methods of the `file-upload-widget` CKAN module, see widget.ts.
 */
import { toggle } from "./dom";
import { _ } from "./i18n";
import * as notify from "./notify";
import { Selection } from "./state";
import { TYPE, type Item, type NewItem, type TrackedFile } from "./types";
import { formatFileSize, generateUUID4, isImageContentType, parseUrl, pastedFileName } from "./utils";
import * as views from "./views";
import type { Widget } from "./widget";

type Cancelable = { preventDefault(): void };

export class SelectionPart {
    _preventDropDefaults(this: Widget, e: JQuery.TriggeredEvent): void {
        e.preventDefault();
        e.stopPropagation();
    }

    _highlightDropZone(this: Widget): void {
        this.dropZoneArea.addClass("active");
    }

    _unhighlightDropZone(this: Widget): void {
        this.dropZoneArea.removeClass("active");
    }

    _onDropFile(this: Widget, e: JQuery.DropEvent): void {
        if (this._isFileNumLimitReached(e)) {
            return;
        }

        const original = e.originalEvent as DragEvent | undefined;

        this._addLocalFiles(Array.from(original?.dataTransfer?.files || []));
    }

    /**
     * Pasting into the modal: files and images from the clipboard are
     * added as local files, a pasted URL is added as a URL item. Text
     * pasted into an input stays in the input.
     */
    _onPaste(this: Widget, e: JQuery.TriggeredEvent): void {
        const data = ((e.originalEvent || e) as ClipboardEvent).clipboardData;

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
                        : new File([file], pastedFileName(file.type, i), { type: file.type }),
                ),
            );

            return;
        }

        if (this.options.disableUrl || $(e.target).is("input, textarea")) {
            return;
        }

        const url = parseUrl(data.getData("text/plain"));

        if (!url) {
            return;
        }

        e.preventDefault();

        if (this._isFileNumLimitReached(e)) {
            return;
        }

        this._registerItem({ id: generateUUID4(), name: url, size: 0, type: TYPE.url });
    }

    _onFileSelected(this: Widget, e: JQuery.ChangeEvent<HTMLInputElement>): void {
        this._addLocalFiles(Array.from(e.target.files || []));

        // the files are tracked by the widget, so the input can be reset.
        // It allows selecting the same file again after it's removed
        this.fileInput.val("");
    }

    /** Validate and register files selected on user's device. */
    _addLocalFiles(this: Widget, files: TrackedFile[]): void {
        if (!files.length) {
            return;
        }

        const slots = this.state.slotsLeft();

        if (files.length > slots) {
            notify.error({
                message: _(
                    "You can't upload more files than the limit (%(limit)s). Select not more than %(left)s file(s).",
                    { limit: this.state.maxFiles, left: slots },
                ),
            });

            return;
        }

        const maxSize = Number(this.options.maxSize) || 0;

        files.forEach((file) => {
            if (maxSize && file.size > maxSize) {
                return notify.error({
                    title: file.name,
                    message: _("The file is too large. The maximum size is %(size)s.", {
                        size: formatFileSize(maxSize),
                    }),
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
                previewUrl: isImageContentType(file.type) ? URL.createObjectURL(file) : null,
            });
        });
    }

    _onUrlImport(this: Widget, e: Cancelable): void {
        if (this._isFileNumLimitReached(e)) {
            return;
        }

        const input = this.urlInput.get(0)!;
        const fileUrl = input.value.trim();

        if (fileUrl.length && input.checkValidity()) {
            input.value = "";
            this._registerItem({ id: generateUUID4(), name: fileUrl, size: 0, type: TYPE.url });
        } else {
            input.focus();
            input.reportValidity();
        }
    }

    /**
     * Add a not yet uploaded file to the selection and show it.
     *
     * @returns whether the item was added
     */
    _registerItem(this: Widget, item: NewItem): boolean {
        // Single file: the saved file stays until the new one is uploaded
        // (see _onFinishUpload), only the earlier failed attempts go away.
        if (this.state.single && !this.state.isDuplicate(item)) {
            this._discardUnsavedItems();
        }

        const stored = this._addFileItem(item);

        if (!stored) {
            this._revokePreview(item);

            return false;
        }

        this._disableUrlWindow();
        this._disableMediaWindow();

        this._toggleSelectedFilesButton();
        this._openSelectionWindow();

        // a single file doesn't need a review: upload it right away
        if (this.state.single) {
            this._uploadFile(stored.id);
        }

        return true;
    }

    /**
     * Single file mode: a file that is already saved (from the gallery) takes
     * the place of the current one. Nothing is touched if the item is a
     * duplicate and will be rejected.
     */
    _replaceCurrentFile(this: Widget, item: NewItem): void {
        if (!this.state.single || this.state.isDuplicate(item)) {
            return;
        }

        this.state.clear().forEach((removed) => this._forgetItem(removed));

        this._updateFileIdsInput();
    }

    /**
     * Single file mode: the file is uploaded, it replaces everything else.
     * Until then the saved file stayed in the field value.
     */
    _keepOnlyItem(this: Widget, id: string): void {
        this.state.keepOnly(id).forEach((removed) => this._forgetItem(removed));
        this._toggleSelectedFilesButton();
    }

    /** Remove the selected files that are not saved and not being uploaded. */
    _discardUnsavedItems(this: Widget): void {
        this.state.discardUnsaved().forEach((item) => this._forgetItem(item));
    }

    /**
     * An item is removed from the selection: drop its element and free what
     * it holds, the local preview and an incomplete multipart upload.
     */
    _forgetItem(this: Widget, item: Item): void {
        this._revokePreview(item);
        this._discardIncompleteUpload(item);
        this._getFileItemById(item.id).remove();
    }

    /**
     * Add an item to the state and to the list of selected files
     *
     * @returns the stored item, null if it was rejected
     */
    _addFileItem(this: Widget, item: NewItem): Item | null {
        const stored = this.state.add(item);

        if (!stored) {
            notify.error({
                title: item.name,
                message: _("File has already been selected."),
            });

            return null;
        }

        // restored items are resolved in any order, but keep their place
        const el = $(views.selectedItem(stored, this.viewContext));
        const next = this.state.items[this.state.items.indexOf(stored) + 1];
        const nextEl = next ? this._getFileItemById(next.id) : $();

        if (nextEl.length) {
            nextEl.before(el);
        } else {
            this.selectedFilesContainer.append(el);
        }

        return stored;
    }

    _revokePreview(this: Widget, item: Partial<Item> | null): void {
        if (item?.previewUrl) {
            URL.revokeObjectURL(item.previewUrl);
            item.previewUrl = null;
        }
    }

    _getFileItemById(this: Widget, fileId: string): JQuery {
        return this.el
            .find(this.const.selectedFileItem)
            .filter((_i, el) => el.getAttribute(this.const.attrFileId) === String(fileId));
    }

    _onRemoveSelectedFile(this: Widget, e: JQuery.ClickEvent): void {
        const fileEl = $(e.target).closest(this.const.selectedFileItem);
        const removed = this.state.remove(fileEl.attr(this.const.attrFileId));

        // files that are being uploaded cannot be removed
        if (!removed) {
            return;
        }

        this._revokePreview(removed);
        this._discardIncompleteUpload(removed);
        fileEl.remove();

        this._toggleFileSelectionWindow(this.state.count() > 0);
        this._toggleSelectedFilesButton();

        // the button that was pressed is gone together with the item
        if (this.state.count() > 0) {
            this.closeSelectedFilesBtn.get(0)?.focus();
        } else {
            this._focusCurrentWindow();
        }

        // we want to update the file ids input only if the file was
        // uploaded, otherwise we wouldn't save it in a file ids input
        if (removed.uploaded) {
            this._updateFileIdsInput();
        }
    }

    _onDiscardSelectedFiles(this: Widget): void {
        this._discardUnsavedItems();

        if (this.state.count() === 0) {
            this._onCloseSelectedFiles();
        }

        this._toggleSelectedFilesButton();
    }

    /** Prevent silent loss of the files that were not uploaded. */
    _onFormSubmit(this: Widget, e: JQuery.SubmitEvent): void {
        if (!this.state.unsaved().length) {
            return;
        }

        e.preventDefault();
        e.stopImmediatePropagation();

        notify.warning({
            title: _("Some files are not uploaded"),
            message: _("Upload or remove the selected files before saving the form."),
        });
    }

    /**
     * Update the field value and the counter on the upload button.
     *
     * We are doing it on:
     *  - selecting a file from media gallery
     *  - removing a selected file
     *  - uploading a file
     */
    _updateFileIdsInput(this: Widget): void {
        this.fileIdsInput.val(this.state.ids().join(","));
        this._updateUploadedFilesCounter();
    }

    _updateUploadedFilesCounter(this: Widget): void {
        const count = Selection.parseIds(this.fileIdsInput.val()).length;

        toggle(this.uploadedFilesCounter, count);
        this.uploadedFilesCounter.text(count);
    }

    /** Recreate selected files from the field value on script init */
    _recreateSelectedFiles(this: Widget): void {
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
                },
            );
        });
    }

    /**
     * If the file was removed from the server, we need to remove it from
     * the field value and the selected files list.
     *
     * This shouldn't be a really common situation, but it can happen if
     * the file was removed from the server by an admin. Or we're syndicating
     * the data from another CKAN instance and the file with the same id
     * doesn't exist for an obvious reason.
     */
    _removeMissingFile(this: Widget, fileId: string): void {
        this.state.finishRestore(fileId);
        this._updateFileIdsInput();
        this._toggleSelectedFilesButton();
    }
}
