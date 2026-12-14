/**
 * Pure helpers of the file upload widget. They know nothing about the DOM
 * or CKAN, so they can be tested in isolation.
 */

/**
 * Generate UUID v4
 * @see https://stackoverflow.com/a/2117523
 *
 * We are generating UUID inside JS just to track the files that are uploaded
 * and to manipulate such files before we will have a real file id.
 */
export function generateUUID4(): string {
    return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16),
    );
}

/**
 * Escape a value so it can be safely interpolated into HTML text or into
 * a double-quoted attribute. File names are user controlled.
 */
export function escapeHtml(value: unknown): string {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/** Escape a value so it can be used as a literal part of a RegExp. */
export function escapeRegExp(value: string): string {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Substitute %(name)s placeholders of an (already translated) string. One
 * pass: a value that contains a placeholder (a file name) is not expanded.
 */
export function fmt(text: string, params: Record<string, unknown> = {}): string {
    return text.replace(/%\((\w+)\)s/g, (match, key: string) =>
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
    );
}

/** An upload of a big file that was started but never completed: not a usable file. */
export function isIncompleteUpload(file: { storage_data?: Record<string, unknown> | null }): boolean {
    return !!file.storage_data?.multipart;
}

/** Format file size in human readable format */
export function formatFileSize(bytes: number | string | null | undefined): string {
    const value = Number(bytes);

    if (!value || value < 0) return "0 B";

    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB", "PB", "EB", "ZB", "YB"];
    const i = Math.min(Math.floor(Math.log(value) / Math.log(k)), sizes.length - 1);

    return parseFloat((value / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

/** Truncate file name if it is longer than the maximum length */
export function truncateFileName(fileName: string | null | undefined, maxLength = 35): string {
    const name = String(fileName ?? "");

    if (name.length <= maxLength) {
        return name;
    }

    const keepLength = Math.floor((maxLength - 3) / 2);
    const start = name.substring(0, keepLength);
    const end = name.substring(name.length - keepLength);

    return `${start}...${end}`;
}

export function isImageContentType(contentType: string | null | undefined): boolean {
    return (contentType || "").startsWith("image");
}

const ICONS: [string, string][] = [
    ["image", "fa-file-image"],
    ["audio", "fa-file-audio"],
    ["video", "fa-file-video"],
    ["text", "fa-file-alt"],
    ["application/pdf", "fa-file-pdf"],
    ["application/vnd.ms-excel", "fa-file-excel"],
    ["application/vnd.openxmlformats-officedocument.spreadsheetml", "fa-file-excel"],
    ["application/zip", "fa-file-archive"],
    ["application/gzip", "fa-file-archive"],
    ["application/x-tar", "fa-file-archive"],
    ["application/vnd.ms-powerpoint", "fa-file-powerpoint"],
    ["application/vnd.openxmlformats-officedocument.presentationml", "fa-file-powerpoint"],
    ["application/msword", "fa-file-word"],
    ["application/vnd.openxmlformats-officedocument", "fa-file-word"],
];

/** Font awesome icon classes based on a file content type */
export function iconForContentType(contentType: string | null | undefined): string {
    const type = contentType || "";
    const match = ICONS.find(([prefix]) => type.startsWith(prefix));

    return `fa ${match ? match[1] : "fa-file"}`;
}

/** @returns the URL, if the pasted text is a single http(s) URL */
export function parseUrl(text: string | null | undefined): string | null {
    const value = (text || "").trim();

    if (!value || /\s/.test(value)) {
        return null;
    }

    try {
        const url = new URL(value);

        return url.protocol === "http:" || url.protocol === "https:" ? value : null;
    } catch {
        return null;
    }
}

/**
 * Clipboard images are all called `image.png`. Give them a unique name.
 *
 * @param index - position among the pasted files
 */
export function pastedFileName(contentType: string | null | undefined, index: number, now?: Date): string {
    const ext =
        ((contentType || "").split("/")[1] || "png").split(/[+;]/)[0].replace(/[^a-z0-9]/gi, "") || "png";
    const stamp = (now || new Date())
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\..*$/, "")
        .replace("T", "-");

    return `pasted-${stamp}${index ? `-${index + 1}` : ""}.${ext}`;
}

/** Turn an error value of the API (string, list, nested object) into text. */
export function formatReason(value: unknown): string {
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
