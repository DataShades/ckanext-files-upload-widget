/**
 * The media gallery: loading, searching and picking previously uploaded files.
 *
 * Methods of the `file-upload-widget` CKAN module, see widget.ts.
 */
import type { ApiError } from "./api";
import { toggle } from "./dom";
import { _ } from "./i18n";
import * as notify from "./notify";
import { TYPE, type FileDetails } from "./types";
import { isIncompleteUpload } from "./utils";
import * as views from "./views";
import type { Widget } from "./widget";

export class GalleryPart {
    /**
     * Load the first page of the gallery if we haven't done it yet or
     * if it's outdated.
     */
    _ensureGalleryLoaded(this: Widget): void {
        if (this.options.disableMedia || !this.galleryStale) {
            return;
        }

        this.galleryStale = false;
        this._loadGallery(false);
    }

    /**
     * Request a page of files matching the current query. A response
     * that is not the latest one is dropped, so a slow answer to an
     * old query cannot overwrite the newer results.
     *
     * @param append - add the next page to the list instead of replacing it
     *   with the first one
     */
    _loadGallery(this: Widget, append: boolean): void {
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
                (error: ApiError) => {
                    if (token !== this.galleryRequest) {
                        return;
                    }

                    // let the next opening try again
                    this.galleryStale = true;
                    this.mediaMoreBtn.prop("disabled", false);

                    notify.error({
                        message: error.message || _("Cannot load the list of files."),
                    });
                },
            );
    }

    _renderGallery(this: Widget, result: { count: number; results: FileDetails[] }, append: boolean, query: string): void {
        const files = result.results;

        if (!append) {
            this.mediaFilesContainer.empty();
            this.galleryLoaded = 0;
            // the checked files are gone together with the old list
            this._updateMediaSelection();
        }

        // incomplete uploads of big files are listed too, but can't be used
        files.filter((file) => !isIncompleteUpload(file)).forEach((file) => {
            const item = $(views.mediaItem(file, this.options.instanceId!, this.viewContext));

            if (query) {
                item.find("label span.file-name").html(views.highlightedName(file.name, query));
            }

            this.mediaFilesContainer.append(item);
        });

        // the offset of the next page counts every file the server returned
        this.galleryLoaded += files.length;

        const isEmpty = this.mediaFilesContainer.children().length === 0;

        toggle(this.mediaFilesContainer, !isEmpty);
        toggle(this.mediaFilesEmptyContainer, isEmpty);
        this.mediaMoreBtn.prop("disabled", false);
        toggle(this.mediaMoreBtn, this.galleryLoaded < result.count);
        this._announceGalleryResults(result.count);
    }

    _onLoadMoreFiles(this: Widget): void {
        this._loadGallery(true);
    }

    /** Search on the server, after the user stops typing. */
    _onFileSearch(this: Widget): void {
        clearTimeout(this.searchTimer);

        this.searchTimer = setTimeout(() => {
            const query = String(this.fileSearchInput.val()).trim();

            if (query === this.galleryQuery) {
                return;
            }

            this.galleryQuery = query;
            this.galleryStale = false;
            this._loadGallery(false);
        }, this.options.searchDelay);
    }

    _announceGalleryResults(this: Widget, count: number): void {
        this._announce(count ? _("Files found: %(count)s", { count }) : _("No files found"));
    }

    _checkedMediaFiles(this: Widget): JQuery<HTMLInputElement> {
        return this.el.find<HTMLInputElement>(`${this.const.mediaFileItem} input:checked`);
    }

    _countSelectedMediaFiles(this: Widget): number {
        return this._checkedMediaFiles().length;
    }

    _onMediaFileCheck(this: Widget, e: JQuery.ChangeEvent<HTMLElement, undefined, HTMLInputElement>): void {
        // a single file: choosing another one moves the choice
        if (this.state.single && e.target.checked) {
            this._checkedMediaFiles().not(e.target).prop("checked", false);
        }

        if (this._countSelectedMediaFiles() > this.state.slotsLeft()) {
            e.target.checked = false;

            this._showLimitError();
        }

        this._updateMediaSelection();
    }

    _updateMediaSelection(this: Widget): void {
        const selected = this._countSelectedMediaFiles();

        this.mediaSelectBtn.find("span").text(selected);
        toggle(this.mediaWindowFooter, !!selected);
    }

    _onMediaFilesSelected(this: Widget): void {
        const selectedFiles = this._checkedMediaFiles();

        // do extra check in case if someone smart will try to bypass the limit
        if (selectedFiles.length > this.state.slotsLeft()) {
            return this._showLimitError();
        }

        selectedFiles.each((_i, element) => {
            const fileItem = $(element).closest("li");
            const attr = (name: string) => fileItem.attr(name) || "";
            const item = {
                id: attr(this.const.attrFileId),
                name: attr(this.const.attrFileName),
                size: attr(this.const.attrFileSize),
                type: TYPE.media,
                uploaded: true,
                contentType: attr(this.const.attrContentType),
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
    }

    _onCancelMediaFileSelect(this: Widget): void {
        this._checkedMediaFiles().prop("checked", false);
        this._updateMediaSelection();
    }
}
