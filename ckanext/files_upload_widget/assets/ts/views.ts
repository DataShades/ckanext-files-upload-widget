/**
 * HTML templates of the widget. Pure functions: data in, string out. Every
 * user controlled value goes through `escapeHtml`.
 */
import type { FileDetails, Item, Translate } from "./types";
import {
    escapeHtml,
    escapeRegExp,
    formatFileSize,
    iconForContentType,
    isImageContentType,
    truncateFileName,
} from "./utils";

export interface ViewContext {
    /** translate function */
    t: Translate;
    /** file download URL */
    downloadUrl: (id: string) => string;
}

/** Element of the list of selected files */
export function selectedItem(item: Item, ctx: ViewContext): string {
    const contentType = item.contentType || "text/plain";
    const preview = isImageContentType(contentType)
        ? item.uploaded
            ? ctx.downloadUrl(item.id)
            : item.previewUrl || ""
        : "";

    // translated outside of the template: the extractor of the messages
    // doesn't see strings inside of `${}`
    const uploadTitle = ctx.t("Upload");
    const removeTitle = ctx.t("Remove");
    const uploadLabel = ctx.t("Upload %(name)s", { name: item.name });
    const removeLabel = ctx.t("Remove %(name)s", { name: item.name });
    const cancelTitle = ctx.t("Cancel the upload");
    const cancelLabel = ctx.t("Cancel the upload of %(name)s", { name: item.name });
    const moveTitle = ctx.t("Drag or use the arrow keys to change the order");
    const moveLabel = ctx.t("Move %(name)s", { name: item.name });

    return `<li
        class="fuw-selected-files--file-item-wrapper fuw-selected-file"
        fuw-file-name="${escapeHtml(item.name)}"
        fuw-file-id="${escapeHtml(item.id)}"
        fuw-file-size="${escapeHtml(item.size)}"
        fuw-file-type="${escapeHtml(item.type)}"
        fuw-file-uploaded="${!!item.uploaded}"
        fuw-file-uploading="${!!item.uploading}"
        >
        <button type="button" class="fuw-selected-files--handle" title="${escapeHtml(moveTitle)}" aria-label="${escapeHtml(moveLabel)}"><i class="fa-solid fa-grip-vertical" aria-hidden="true"></i></button>
        <div class="fuw-selected-files--file-preview">
            <div class="file-tile--file-icon">
                ${
                    preview
                        ? `<object data="${escapeHtml(preview)}" type="${escapeHtml(contentType)}"></object>`
                        : `<i class="${iconForContentType(contentType)}"></i>`
                }
            </div>
        </div>
        <div class="fuw-selected-files--file-info">
            <div class="fuw-selected-files--file-name" title="${escapeHtml(item.name)}">${escapeHtml(truncateFileName(item.name))}</div>
            <div class="fuw-selected-files--file-size">${formatFileSize(item.size)}</div>
            <div class="fuw-selected-files--file-status"></div>
        </div>
        <div class="fuw-selected-files--file-control">
            ${
                !item.uploaded
                    ? `<button type="button" class="file-tile--file-upload" title="${escapeHtml(uploadTitle)}" aria-label="${escapeHtml(uploadLabel)}"><i class="fa-solid fa-upload" aria-hidden="true"></i></button>
            <button type="button" class="file-tile--file-cancel hidden" title="${escapeHtml(cancelTitle)}" aria-label="${escapeHtml(cancelLabel)}"><i class="fa-solid fa-ban" aria-hidden="true"></i></button>`
                    : ""
            }
            <button type="button" class="file-tile--file-remove" title="${escapeHtml(removeTitle)}" aria-label="${escapeHtml(removeLabel)}"><i class="fa-solid fa-times" aria-hidden="true"></i></button>
        </div>
        <div class="fuw-selected-files--progress"></div>
    </li>
    `;
}

/**
 * Progress of an upload: a native `<progress>`, filled by the upload events.
 * It has no value(an indeterminate bar) while the upload waits for its turn,
 * and is removed when the upload ends.
 */
export function progress(item: Item, ctx: ViewContext): string {
    const label = ctx.t("Upload progress of %(name)s", { name: item.name });

    return `<progress max="1" aria-label="${escapeHtml(label)}"></progress>`;
}

/**
 * Element of the media gallery
 *
 * @param instanceId - used to make checkbox IDs unique
 */
export function mediaItem(file: FileDetails, instanceId: string, ctx: ViewContext): string {
    const contentType = file.content_type || "";
    const inputId = escapeHtml(`file-item-${instanceId}-${file.id}`);

    return `
        <li
            class="files--file-item"
            fuw-file-name="${escapeHtml(file.name)}"
            fuw-file-id="${escapeHtml(file.id)}"
            fuw-file-size="${escapeHtml(file.size)}"
            fuw-file-type="media"
            fuw-file-content-type="${escapeHtml(contentType)}">
            <input type="checkbox" name="${inputId}" id="${inputId}">
            <label for="${inputId}">
                ${
                    isImageContentType(contentType)
                        ? `<object data="${escapeHtml(ctx.downloadUrl(file.id))}" type="${escapeHtml(contentType)}"></object>`
                        : `<i class="${iconForContentType(contentType)}"></i>`
                }
                <span class="file-name">${escapeHtml(truncateFileName(file.name))}</span>
                <span class="file-size text-muted">(${formatFileSize(file.size)})</span>
            </label>
        </li>
    `;
}

/**
 * File name with the matches of the search query wrapped into a
 * `<span class="highlight">`. The match cannot hit an HTML entity, because
 * the raw name is split first and only then every part is escaped.
 */
export function highlightedName(name: string, query: string): string {
    const shown = truncateFileName(name);

    if (!query) {
        return escapeHtml(shown);
    }

    // the capturing group puts every match at an odd index
    return shown
        .split(new RegExp(`(${escapeRegExp(query)})`, "gi"))
        .map((part, idx) => (idx % 2 ? `<span class='highlight'>${escapeHtml(part)}</span>` : escapeHtml(part)))
        .join("");
}
