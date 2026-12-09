/**
 * Toasts of the widget. Every message goes through here, so this is the only
 * place that knows how a toast is shown:
 *
 * - CKAN >= 2.12 has `ckan.toast` (Bootstrap 5, dark theme, aria-live);
 * - CKAN 2.11 doesn't, so a small Bootstrap 5 toast is built here.
 *
 * `title` and `message` are PLAIN TEXT. `ckan.toast` puts them into the markup
 * as HTML, and the text contains file names, which are chosen by users: they
 * are escaped for it here, so callers never have to think about it. The
 * fallback uses `textContent`, which cannot inject anything.
 */
(function (root) {
    "use strict";

    const ns = (root.fuw = root.fuw || {});
    const { escapeHtml } = ns.utils || require("./fuw-utils.js");

    // our levels -> Bootstrap contextual classes
    const TYPES = { error: "danger", success: "success", warning: "warning" };

    const options = {
        /** How long a toast stays on the screen, ms. */
        delay: 7000,
        position: "bottom-right",
    };

    const hasCkanToast = () => !!(root.ckan && typeof root.ckan.toast === "function");

    function viaCkanToast(level, title, message) {
        root.ckan.toast({
            type: TYPES[level],
            title: escapeHtml(title),
            message: escapeHtml(message),
            delay: options.delay,
            position: options.position,
        });
    }

    const CONTAINER_ID = "fuw-toasts";

    function container() {
        const doc = root.document;
        let el = doc.getElementById(CONTAINER_ID);

        if (!el) {
            el = doc.createElement("div");
            el.id = CONTAINER_ID;
            el.className = "toast-container position-fixed bottom-0 end-0 p-3";
            el.setAttribute("aria-live", "polite");
            el.setAttribute("aria-atomic", "true");
            doc.body.appendChild(el);
        }

        return el;
    }

    /** Bootstrap 5 markup, built with DOM calls and `textContent` only. */
    function viaFallback(level, title, message) {
        const doc = root.document;
        const type = TYPES[level];

        const toast = doc.createElement("div");
        toast.className = `toast show align-items-center border-0 text-bg-${type}`;
        toast.setAttribute("role", level === "error" ? "alert" : "status");

        const row = doc.createElement("div");
        row.className = "d-flex";

        const body = doc.createElement("div");
        body.className = "toast-body";

        if (title) {
            const heading = doc.createElement("strong");
            heading.className = "d-block";
            heading.textContent = title;
            body.appendChild(heading);
        }

        body.appendChild(doc.createTextNode(message));

        const close = doc.createElement("button");
        close.type = "button";
        close.className = `btn-close me-2 m-auto${type === "warning" ? "" : " btn-close-white"}`;
        close.setAttribute("aria-label", "Close");

        const remove = () => toast.remove();
        close.addEventListener("click", remove);
        root.setTimeout(remove, options.delay);

        row.append(body, close);
        toast.appendChild(row);
        container().appendChild(toast);
    }

    /**
     * The live region of the widget. An open modal makes the rest of the page
     * inert for screen readers, so a toast, which lives in the `body`, is not
     * announced while the modal is open. The widget has a visually hidden
     * `role="status"` element inside of the modal and registers it here.
     * When the modal is closed the region is hidden and the toast is the
     * feedback, so nothing is announced twice.
     */
    let liveRegion = null;

    function bindRegion(el) {
        liveRegion = el || null;
    }

    /**
     * Put the text into a live region.
     *
     * @param {String} text - plain text
     * @param {Element} [region] - defaults to the registered one
     */
    function announce(text, region) {
        region = region || liveRegion;
        text = text === undefined || text === null ? "" : String(text);

        if (!region || !text) {
            return;
        }

        // the same text twice in a row is not announced again, unless it changes
        region.textContent = region.textContent === text ? `${text}\u00a0` : text;
    }

    function show(level, { title, message } = {}) {
        title = title === undefined || title === null ? "" : String(title);
        message = message === undefined || message === null ? "" : String(message);

        // a toast needs a body: a lone title becomes the body
        if (!message) {
            [message, title] = [title, ""];
        }

        if (!message) {
            return;
        }

        announce(title ? `${title}: ${message}` : message);
        (hasCkanToast() ? viaCkanToast : viaFallback)(level, title, message);
    }

    ns.notify = {
        error: (opts) => show("error", opts),
        success: (opts) => show("success", opts),
        warning: (opts) => show("warning", opts),
        announce,
        bindRegion,
        options,
        /** Is the toast of CKAN used, or the fallback. */
        usesCkanToast: hasCkanToast,
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = ns.notify;
    }
})(typeof window !== "undefined" ? window : globalThis);
