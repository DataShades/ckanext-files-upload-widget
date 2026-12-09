/**
 * Pure helpers of the file upload widget. They know nothing about the DOM
 * or CKAN, so they can be tested in isolation.
 */
(function (root) {
    "use strict";

    const ns = (root.fuw = root.fuw || {});

    /**
     * Generate UUID v4
     * @see https://stackoverflow.com/a/2117523
     *
     * We are generating UUID inside JS just to track the files that are uploaded
     * and to manipulate such files before we will have a real file id.
     *
     * @returns {String} - UUID v4
     */
    function generateUUID4() {
        return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
            (
                +c ^
                (root.crypto.getRandomValues(new Uint8Array(1))[0] &
                    (15 >> (+c / 4)))
            ).toString(16)
        );
    }

    /**
     * Escape a value so it can be safely interpolated into HTML text or into
     * a double-quoted attribute. File names are user controlled.
     *
     * @param {*} value
     * @returns {String}
     */
    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    /**
     * Escape a value so it can be used as a literal part of a RegExp.
     *
     * @param {String} value
     * @returns {String}
     */
    function escapeRegExp(value) {
        return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    /**
     * Substitute %(name)s placeholders of an (already translated) string.
     *
     * @param {String} text
     * @param {Object} params
     * @returns {String}
     */
    function fmt(text, params = {}) {
        return Object.entries(params).reduce(
            (acc, [key, value]) => acc.split(`%(${key})s`).join(value),
            text
        );
    }

    /**
     * Format file size in human readable format
     *
     * @param {Number} bytes
     * @returns {String} formatted file size
     */
    function formatFileSize(bytes) {
        bytes = Number(bytes);

        if (!bytes || bytes < 0) return "0 B";

        const k = 1024;
        const sizes = ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
        const i = Math.min(
            Math.floor(Math.log(bytes) / Math.log(k)),
            sizes.length - 1
        );

        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
    }

    /**
     * Truncate file name if it is longer than the maximum length
     *
     * @param {String} fileName
     * @param {Number} maxLength
     * @returns {String} truncated file name
     */
    function truncateFileName(fileName, maxLength = 35) {
        fileName = String(fileName ?? "");

        if (fileName.length <= maxLength) {
            return fileName;
        }

        const keepLength = Math.floor((maxLength - 3) / 2);
        const start = fileName.substring(0, keepLength);
        const end = fileName.substring(fileName.length - keepLength);

        return `${start}...${end}`;
    }

    /**
     * @param {String} contentType
     * @returns {Boolean} is content type an image
     */
    function isImageContentType(contentType) {
        return (contentType || "").startsWith("image");
    }

    const ICONS = [
        ["image", "fa-file-image"],
        ["audio", "fa-file-audio"],
        ["video", "fa-file-video"],
        ["text", "fa-file-alt"],
        ["application/pdf", "fa-file-pdf"],
        ["application/vnd.ms-excel", "fa-file-excel"],
        [
            "application/vnd.openxmlformats-officedocument.spreadsheetml",
            "fa-file-excel",
        ],
        ["application/zip", "fa-file-archive"],
        ["application/gzip", "fa-file-archive"],
        ["application/x-tar", "fa-file-archive"],
        ["application/vnd.ms-powerpoint", "fa-file-powerpoint"],
        [
            "application/vnd.openxmlformats-officedocument.presentationml",
            "fa-file-powerpoint",
        ],
        ["application/msword", "fa-file-word"],
        ["application/vnd.openxmlformats-officedocument", "fa-file-word"],
    ];

    /**
     * Get font awesome icon classes based on a file content type
     *
     * @param {String} contentType
     * @returns {String}
     */
    function iconForContentType(contentType) {
        contentType = contentType || "";
        const match = ICONS.find(([prefix]) => contentType.startsWith(prefix));

        return `fa ${match ? match[1] : "fa-file"}`;
    }

    /**
     * @param {String} text - pasted text
     * @returns {String|null} - the URL, if the text is a single http(s) URL
     */
    function parseUrl(text) {
        text = (text || "").trim();

        if (!text || /\s/.test(text)) {
            return null;
        }

        try {
            const url = new URL(text);

            return url.protocol === "http:" || url.protocol === "https:"
                ? text
                : null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Clipboard images are all called `image.png`. Give them a unique name.
     *
     * @param {String} contentType
     * @param {Number} index - position among the pasted files
     * @param {Date} [now]
     * @returns {String}
     */
    function pastedFileName(contentType, index, now) {
        const ext = ((contentType || "").split("/")[1] || "png")
            .split(/[+;]/)[0]
            .replace(/[^a-z0-9]/gi, "") || "png";
        const stamp = (now || new Date())
            .toISOString()
            .replace(/[-:]/g, "")
            .replace(/\..*$/, "")
            .replace("T", "-");

        return `pasted-${stamp}${index ? `-${index + 1}` : ""}.${ext}`;
    }

    /**
     * Turn an error value of the API (string, list, nested object) into text.
     *
     * @param {*} value
     * @returns {String}
     */
    function formatReason(value) {
        if (Array.isArray(value)) {
            return value.map(formatReason).join(", ");
        }

        if (value && typeof value === "object") {
            return Object.entries(value)
                .map(([k, v]) => `${k}: ${formatReason(v)}`)
                .join("; ");
        }

        return String(value);
    }

    ns.utils = {
        formatReason,
        parseUrl,
        pastedFileName,
        generateUUID4,
        escapeHtml,
        escapeRegExp,
        fmt,
        formatFileSize,
        truncateFileName,
        isImageContentType,
        iconForContentType,
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = ns.utils;
    }
})(typeof window !== "undefined" ? window : globalThis);
