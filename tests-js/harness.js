// Loads the real widget source into jsdom with stubbed CKAN globals.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const JS_DIR = path.resolve(__dirname, "../ckanext/files_upload_widget/assets/js");
// same order as in assets/webassets.yml
const SOURCES = [
    "fuw-utils.js",
    "fuw-state.js",
    "fuw-views.js",
    "fuw-api.js",
    "fuw-notify.js",
    "fuw-part-navigation.js",
    "fuw-part-selection.js",
    "fuw-part-upload.js",
    "fuw-part-gallery.js",
    "file-upload-widget.js",
].map((name) => path.join(JS_DIR, name));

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
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// Mirrors the structure of templates/scheming/form_snippets/files_upload_widget.html
const FIXTURE = (accept = "*", value = "") => `
<form id="f"><div class="file-upload-widget">
  <span class="fuw-uploaded-files-counter hidden">0</span>
  <input type="file" multiple accept="${accept}">
  <input class="fuw-value-input" type="hidden" name="field" value="${value}">
  <div class="modal">
  <div class="modal-dialog">
  <div class="modal-content">
  <div class="modal-header">
    <button type="button" class="fuw-cancel-btn hidden"></button>
    <button type="button" class="fuw-open-selected-btn hidden"><span>0</span></button>
  </div>
  <div class="fuw-main-window">
    <div class="fuw-main-window__dropzone"></div>
    <button type="button" class="btn-file-input"></button>
    <button type="button" class="btn-url-input"></button>
    <button type="button" class="btn-media-input"></button>
  </div>
  <div class="fuw-url-input hidden"><input type="url" required disabled><button type="button" class="btn-url-import"></button></div>
  <div class="fuw-media-input hidden">
    <input type="search" class="fuw-media-input--search" disabled>
    <ul class="fuw-media-input--files"></ul>
    <button type="button" class="fuw-media-input--more hidden"></button>
    <div class="fuw-media-input--empty"></div>
  </div>
  <div class="modal-footer modal-footer--media hidden">
    <button type="button" class="fuw-media-select-btn"><span>0</span></button>
    <button type="button" class="btn-cancel-file-select"></button>
  </div>
  </div>
  <div class="modal-content fuw-selected-files hidden">
    <ul class="fuw-selected-files--list"></ul>
    <button type="button" class="fuw-discard-btn"></button>
    <button type="button" class="fuw-upload-all-btn"></button>
    <button type="button" class="fuw-close-selected-btn"></button>
  </div>
  <div class="fuw-status" role="status"></div>
  </div></div>
  <button type="submit" id="submit"></button>
</div></form>`;

class FakeAdapter extends EventTarget {
    constructor(settings) {
        super();
        this.settings = settings;
        this.uploads = [];
    }
    upload(file) {
        this.uploads.push(file);
    }
}

/**
 * @param {Object} opts
 * @param {Object} opts.options - module options
 * @param {String} opts.accept
 * @param {String} opts.value - initial field value
 * @param {Function} opts.api - (action, query) => {result}|{error} for GET calls
 */
async function setup({ options = {}, accept = "*", value = "", api, ckanToast: hasCkanToast = true } = {}) {
    const dom = new JSDOM(`<!doctype html><body>${FIXTURE(accept, value)}</body>`, {
        runScripts: "outside-only",
        pretendToBeVisual: true,
    });
    const { window } = dom;
    const $ = require("jquery")(window);

    const toasts = [];
    const LEVELS = { danger: "error", success: "success", warning: "warning" };

    /**
     * `ckan.toast` of CKAN >= 2.12. Like the real one it puts `title` and `message`
     * into the markup as HTML, so an injection shows up in the DOM of the tests.
     */
    const ckanToast = ({ type, title = "", message }) => {
        toasts.push({ level: LEVELS[type], title, message });

        const el = window.document.createElement("div");
        el.className = "toast";
        el.innerHTML = `<div class="toast-header"><strong>${title}</strong></div><div class="toast-body">${message}</div>`;
        window.document.body.appendChild(el);
    };
    const progress = [];

    let factory = null;
    window.$ = window.jQuery = $;
    $.proxyAll = (obj, re) => {
        for (const key of Object.keys(obj)) {
            if (re.test(key) && typeof obj[key] === "function") {
                obj[key] = obj[key].bind(obj);
            }
        }
    };
    window.ckan = { module: (_name, f) => (factory = f) };
    if (hasCkanToast) {
        window.ckan.toast = ckanToast;
    }
    window.ProgressBar = {
        Line: class {
            constructor(el) {
                this.el = el;
                this.destroyed = false;
                progress.push(this);
            }
            animate() {}
            destroy() {
                this.destroyed = true;
            }
        },
    };
    window.URL.createObjectURL = () => "blob:fake";
    window.URL.revokeObjectURL = () => {};

    SOURCES.forEach((file) => window.eval(fs.readFileSync(file, "utf8")));

    const adapters = [];
    const calls = [];
    const sandbox = {
        files: {
            adapters: {
                Standard: class extends FakeAdapter {
                    constructor(s) {
                        super(s);
                        adapters.push(this);
                    }
                },
            },
        },
        client: {
            call: (method, action, query, ok, fail) => {
                calls.push({ action, query });
                const resp = api ? api(action, query) : { result: { results: [] } };
                if (resp.pending) {
                    return; // the request never completes
                }
                if (resp.error) {
                    fail({ responseJSON: { error: resp.error } });
                } else {
                    ok(resp);
                }
            },
        },
    };

    const instantiate = async (el, extra = {}) => {
        const mod = factory($, (s) => ({ fetch: () => s }), { _: ckanI18n });
        mod.el = $(el);
        mod.sandbox = sandbox;
        mod.options = Object.assign({}, mod.options, { instanceId: "t1" }, options, extra);
        mod.initialize();
        await settle();

        return mod;
    };

    const mod = await instantiate(window.document.querySelector(".file-upload-widget"));

    // one more widget on the same page: the factory is evaluated once per page
    const addWidget = async () => {
        const holder = window.document.createElement("div");
        holder.innerHTML = FIXTURE(accept, "");
        window.document.body.appendChild(holder);

        return instantiate(holder.querySelector(".file-upload-widget"), { instanceId: "t2" });
    };

    const makeFile = (name, type = "text/plain", size = 10) => {
        const f = new window.File([new Array(size + 1).join("x")], name, { type });
        return f;
    };

    return { window, $, mod, toasts, progress, calls, adapters, makeFile, settle, addWidget, root: mod.el };
}

module.exports = { setup, settle, SOURCES };
