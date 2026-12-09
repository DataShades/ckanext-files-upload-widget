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
import { escapeHtml } from "./utils";

type Level = "error" | "success" | "warning";

interface Message {
    title?: unknown;
    message?: unknown;
}

// our levels -> Bootstrap contextual classes
const TYPES: Record<Level, string> = { error: "danger", success: "success", warning: "warning" };

export const options = {
    /** How long a toast stays on the screen, ms. */
    delay: 7000,
    position: "bottom-right",
};

/** Is the toast of CKAN used, or the fallback. */
export const usesCkanToast = (): boolean => typeof window.ckan?.toast === "function";

function viaCkanToast(level: Level, title: string, message: string): void {
    window.ckan.toast!({
        type: TYPES[level],
        title: escapeHtml(title),
        message: escapeHtml(message),
        delay: options.delay,
        position: options.position,
    });
}

const CONTAINER_ID = "fuw-toasts";

function container(): HTMLElement {
    let el = document.getElementById(CONTAINER_ID);

    if (!el) {
        el = document.createElement("div");
        el.id = CONTAINER_ID;
        el.className = "toast-container position-fixed bottom-0 end-0 p-3";
        el.setAttribute("aria-live", "polite");
        el.setAttribute("aria-atomic", "true");
        document.body.appendChild(el);
    }

    return el;
}

/** Bootstrap 5 markup, built with DOM calls and `textContent` only. */
function viaFallback(level: Level, title: string, message: string): void {
    const type = TYPES[level];

    const toast = document.createElement("div");
    toast.className = `toast show align-items-center border-0 text-bg-${type}`;
    toast.setAttribute("role", level === "error" ? "alert" : "status");

    const row = document.createElement("div");
    row.className = "d-flex";

    const body = document.createElement("div");
    body.className = "toast-body";

    if (title) {
        const heading = document.createElement("strong");
        heading.className = "d-block";
        heading.textContent = title;
        body.appendChild(heading);
    }

    body.appendChild(document.createTextNode(message));

    const close = document.createElement("button");
    close.type = "button";
    close.className = `btn-close me-2 m-auto${type === "warning" ? "" : " btn-close-white"}`;
    close.setAttribute("aria-label", "Close");

    const remove = () => toast.remove();
    close.addEventListener("click", remove);
    window.setTimeout(remove, options.delay);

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
let liveRegion: Element | null = null;

export function bindRegion(el: Element | null | undefined): void {
    liveRegion = el || null;
}

/**
 * Put the text into a live region.
 *
 * @param text - plain text
 * @param region - defaults to the registered one
 */
export function announce(text: unknown, region?: Element | null): void {
    const target = region || liveRegion;
    const value = text === undefined || text === null ? "" : String(text);

    if (!target || !value) {
        return;
    }

    // the same text twice in a row is not announced again, unless it changes
    target.textContent = target.textContent === value ? `${value} ` : value;
}

function show(level: Level, { title, message }: Message = {}): void {
    let titleText = title === undefined || title === null ? "" : String(title);
    let messageText = message === undefined || message === null ? "" : String(message);

    // a toast needs a body: a lone title becomes the body
    if (!messageText) {
        [messageText, titleText] = [titleText, ""];
    }

    if (!messageText) {
        return;
    }

    announce(titleText ? `${titleText}: ${messageText}` : messageText);
    (usesCkanToast() ? viaCkanToast : viaFallback)(level, titleText, messageText);
}

export const error = (opts?: Message): void => show("error", opts);
export const success = (opts?: Message): void => show("success", opts);
export const warning = (opts?: Message): void => show("warning", opts);
