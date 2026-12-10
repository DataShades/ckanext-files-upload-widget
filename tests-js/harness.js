// Runs the built bundle in jsdom, on the markup the template really renders,
// with stubbed CKAN globals.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { inject } from "vitest";

/**
 * The form snippet rendered by CKAN, see test_form_snippet_fixture.py. It is
 * regenerated from the template, never edited by hand.
 */
/** jQuery is loaded into every page as a script, like CKAN does */
const JQUERY = readFileSync(createRequire(import.meta.url).resolve("jquery"), "utf8");

const SNIPPET = readFileSync(resolve(import.meta.dirname, "fixtures/form-snippet.html"), "utf8");

/** Markup of one widget: the snippet with its own ID, `accept` and value. */
function widgetMarkup(document, id, accept, value) {
    const holder = document.createElement("div");
    holder.innerHTML = SNIPPET.replaceAll("__WIDGET_ID__", id);
    holder.querySelector('input[type="file"]').setAttribute("accept", accept);
    holder.querySelector(".fuw-value-input").setAttribute("value", value);

    return holder.firstElementChild;
}

/**
 * `ckan.i18n._` of CKAN: formats the text with Jed's sprintf, so a named
 * placeholder without a value throws, exactly like on a real page.
 */
function ckanI18n(text, values) {
    values = values || {};

    return String(text).replace(/%\((\w+)\)s/g, (_m, name) => {
        if (!(name in values)) {
            throw new Error(`[sprintf] property "${name}" does not exist`);
        }

        return values[name];
    });
}

/** Let the promises of the widget(API calls) settle. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const LEVELS = { danger: "error", success: "success", warning: "warning" };

/**
 * `ckan.toast` of CKAN >= 2.12. Like the real one it puts `title` and `message`
 * into the markup as HTML, so an injection shows up in the DOM of the tests.
 *
 * @returns {{toast: Function, toasts: Object[]}} the stub and the list of the shown toasts
 */
export function stubCkanToast(window) {
    const toasts = [];
    const toast = ({ type, title = "", message }) => {
        toasts.push({ level: LEVELS[type], title, message });

        const el = window.document.createElement("div");
        el.className = "toast";
        el.innerHTML = `<div class="toast-header"><strong>${title}</strong></div><div class="toast-body">${message}</div>`;
        window.document.body.appendChild(el);
    };

    return { toast, toasts };
}

/** An adapter of ckanext-files that does nothing: the tests dispatch its events. */
class FakeAdapter extends EventTarget {
    constructor(settings) {
        super();
        this.settings = settings;
        this.uploads = [];
        this.resumes = [];
        this.paused = [];
    }
    upload(file) {
        this.uploads.push(file);
    }
    /** a result of an attempt: the widget reacts on the next tick */
    emit(type, detail = {}) {
        this.dispatchEvent(new CustomEvent(type, { detail: { file: this.uploads[0] || this.resumes[0]?.file, ...detail } }));
    }
}

class FakeMultipart extends FakeAdapter {
    resume(file, id) {
        this.resumes.push({ file, id });
    }
    pause(file) {
        this.paused.push(file);
    }
}

/**
 * @param {Object} opts
 * @param {Object} opts.options - module options
 * @param {String} opts.accept
 * @param {String} opts.value - initial field value
 * @param {Function} opts.api - (action, query) => {result}|{error}|{pending}, or a promise of it, for GET calls
 * @param {Boolean} opts.ckanToast - CKAN >= 2.12 has `ckan.toast`, 2.11 doesn't
 */
export async function setup({
    options = {},
    accept = "*",
    value = "",
    api,
    ckanToast: hasCkanToast = true,
    multipart = true,
} = {}) {
    const dom = new JSDOM(`<!doctype html><body><form id="f"><button type="submit" id="submit"></button></form></body>`, {
        runScripts: "outside-only",
        pretendToBeVisual: true,
    });
    const { window } = dom;
    const form = window.document.getElementById("f");
    form.prepend(widgetMarkup(window.document, "t1", accept, value));

    window.eval(JQUERY);
    const $ = window.jQuery;
    const { toast, toasts } = stubCkanToast(window);

    let factory = null;
    $.proxyAll = (obj, re) => {
        for (const key in obj) {
            if (re.test(key) && typeof obj[key] === "function") {
                obj[key] = obj[key].bind(obj);
            }
        }
    };
    window.ckan = { module: (_name, f) => (factory = f) };
    if (hasCkanToast) {
        window.ckan.toast = toast;
    }
    window.URL.createObjectURL = () => "blob:fake";
    window.URL.revokeObjectURL = () => {};

    window.eval(inject("bundle"));

    // every upload attempt creates its own adapter
    const adapters = [];
    const calls = [];
    const sandbox = {
        files: {
            adapters: {
                Standard: class extends FakeAdapter {
                    constructor(s) {
                        super(s);
                        this.kind = "Standard";
                        adapters.push(this);
                    }
                },
                Multipart: multipart
                    ? class extends FakeMultipart {
                          constructor(s) {
                              super(s);
                              this.kind = "Multipart";
                              adapters.push(this);
                          }
                      }
                    : undefined,
            },
        },
        client: {
            call: (method, action, query, ok, fail) => {
                calls.push({ method, action, query });
                const resp = api ? api(action, query) : { result: { results: [] } };
                if (resp.pending) {
                    return; // the request never completes
                }
                const answer = (r) => (r.error ? fail({ responseJSON: { error: r.error } }) : ok(r));
                if (typeof resp.then === "function") {
                    resp.then(answer); // completes when the test decides
                } else {
                    answer(resp);
                }
            },
        },
    };

    // what CKAN does: the properties are the prototype of the instance
    const instantiate = async (el, extra = {}) => {
        const properties = factory($, (s) => ({ fetch: () => s }), { _: ckanI18n });
        const mod = Object.create(properties);
        mod.el = $(el);
        mod.sandbox = sandbox;
        mod.options = Object.assign({}, properties.options, { instanceId: el.dataset.moduleInstanceId }, options, extra);
        mod.initialize();
        await settle();

        return mod;
    };

    const mod = await instantiate(form.querySelector(".file-upload-widget"));

    // one more widget on the same page: the factory is evaluated once per page
    const addWidget = async () => {
        const el = widgetMarkup(window.document, "t2", accept, "");
        window.document.body.appendChild(el);

        return instantiate(el, { instanceId: "t2" });
    };

    const makeFile = (name, type = "text/plain", size = 10) =>
        new window.File([new Array(size + 1).join("x")], name, { type });

    /** The adapter of the latest upload attempt */
    const lastAdapter = () => adapters.at(-1);

    return { window, $, mod, toasts, calls, adapters, lastAdapter, makeFile, settle, addWidget, root: mod.el };
}
