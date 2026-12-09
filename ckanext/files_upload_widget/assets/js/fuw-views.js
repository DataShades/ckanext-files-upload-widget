/**
 * HTML templates of the widget. Pure functions: data in, string out. Every
 * user controlled value goes through `escapeHtml`.
 */
(function (root) {
    "use strict";

    const ns = (root.fuw = root.fuw || {});
    const utils = ns.utils || require("./fuw-utils.js");
    const { escapeHtml, escapeRegExp } = utils;

    /**
     * @typedef {Object} ViewContext
     * @property {(text: String) => String} t - translate function
     * @property {(id: String) => String} downloadUrl - file download URL
     */

    /**
     * Element of the list of selected files
     *
     * @param {Object} item - Selection item
     * @param {ViewContext} ctx
     * @returns {String}
     */
    function selectedItem(item, ctx) {
        const contentType = item.contentType || "text/plain";
        const preview = utils.isImageContentType(contentType)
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

        return `<li
            class="fuw-selected-files--file-item-wrapper fuw-selected-file"
            fuw-file-name="${escapeHtml(item.name)}"
            fuw-file-id="${escapeHtml(item.id)}"
            fuw-file-size="${escapeHtml(item.size)}"
            fuw-file-type="${escapeHtml(item.type)}"
            fuw-file-uploaded="${!!item.uploaded}"
            fuw-file-uploading="${!!item.uploading}"
            >
            <div class="fuw-selected-files--file-preview">
                <div class="file-tile--file-icon">
                    ${
                        preview
                            ? `<object data="${escapeHtml(preview)}" type="${escapeHtml(contentType)}"></object>`
                            : `<i class="${utils.iconForContentType(contentType)}"></i>`
                    }
                </div>
            </div>
            <div class="fuw-selected-files--file-info">
                <div class="fuw-selected-files--file-name" title="${escapeHtml(item.name)}">${escapeHtml(utils.truncateFileName(item.name))}</div>
                <div class="fuw-selected-files--file-size">${utils.formatFileSize(item.size)}</div>
            </div>
            <div class="fuw-selected-files--file-control">
                ${
                    !item.uploaded
                        ? `<button type="button" class="file-tile--file-upload" title="${escapeHtml(uploadTitle)}" aria-label="${escapeHtml(uploadLabel)}"><i class="fa-solid fa-upload" aria-hidden="true"></i></button>`
                        : ""
                }
                <button type="button" class="file-tile--file-remove" title="${escapeHtml(removeTitle)}" aria-label="${escapeHtml(removeLabel)}"><i class="fa-solid fa-times" aria-hidden="true"></i></button>
            </div>
            <div class="fuw-selected-files--progress"></div>
        </li>
        `;
    }

    /**
     * Element of the media gallery
     *
     * @param {Object} file - file details returned by the API
     * @param {String} instanceId - used to make checkbox IDs unique
     * @param {ViewContext} ctx
     * @returns {String}
     */
    function mediaItem(file, instanceId, ctx) {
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
                        utils.isImageContentType(contentType)
                            ? `<object data="${escapeHtml(ctx.downloadUrl(file.id))}" type="${escapeHtml(contentType)}"></object>`
                            : `<i class="${utils.iconForContentType(contentType)}"></i>`
                    }
                    <span class="file-name">${escapeHtml(utils.truncateFileName(file.name))}</span>
                    <span class="file-size text-muted">(${utils.formatFileSize(file.size)})</span>
                </label>
            </li>
        `;
    }

    /**
     * File name with the matches of the search query wrapped into a
     * `<span class="highlight">`. The match cannot hit an HTML entity, because
     * the raw name is split first and only then every part is escaped.
     *
     * @param {String} name
     * @param {String} query
     * @returns {String}
     */
    function highlightedName(name, query) {
        const shown = utils.truncateFileName(name);

        if (!query) {
            return escapeHtml(shown);
        }

        // the capturing group puts every match at an odd index
        return shown
            .split(new RegExp(`(${escapeRegExp(query)})`, "gi"))
            .map((part, idx) =>
                idx % 2
                    ? `<span class='highlight'>${escapeHtml(part)}</span>`
                    : escapeHtml(part)
            )
            .join("");
    }

    ns.views = { selectedItem, mediaItem, highlightedName };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = ns.views;
    }
})(typeof window !== "undefined" ? window : globalThis);
