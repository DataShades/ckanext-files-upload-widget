// @vitest-environment jsdom
// The module is tested directly, in the DOM of jsdom; the end-to-end tests at
// the bottom go through the bundle, like the other widget tests.
import assert from "node:assert";
import { beforeEach, test } from "vitest";
import * as notify from "../ckanext/files_upload_widget/assets/ts/notify";
import { settle, setup, stubCkanToast } from "./harness.js";

const EVIL = `"><img src=x onerror=alert(1)>.txt`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const injected = (w) => w.window.document.querySelectorAll("img, script").length;

/** A clean page, with `ckan.toast`(CKAN >= 2.12) or without it(2.11). */
const page = ({ ckanToast = true } = {}) => {
    document.body.innerHTML = "";
    const { toast, toasts } = stubCkanToast(window);
    window.ckan = ckanToast ? { toast } : {};

    return { window, toasts };
};

beforeEach(() => {
    notify.options.delay = 7000;
});

// ---- CKAN >= 2.12: ckan.toast -------------------------------------------------

test("ckan.toast is used when CKAN has it", () => {
    const w = page();

    assert.strictEqual(notify.usesCkanToast(), true);
    notify.error({ title: "T", message: "M" });
    notify.success({ message: "ok" });
    notify.warning({ message: "careful" });

    assert.deepStrictEqual(w.toasts.map((t) => t.level), ["error", "success", "warning"]);
    assert.ok(w.window.document.querySelectorAll(".toast").length === 3);
    assert.ok(!w.window.document.getElementById("fuw-toasts"), "the fallback is not built");
});

test("ckan.toast: text reaches the toast escaped, so nothing is injected", () => {
    const w = page();

    notify.error({ title: EVIL, message: `${EVIL} is not allowed` });
    notify.success({ title: EVIL, message: "x" });
    notify.warning({ title: EVIL, message: "x" });

    assert.strictEqual(injected(w), 0);
    const header = w.window.document.querySelector(".toast-header strong");
    assert.strictEqual(header.textContent, EVIL, "the name is shown as text, unchanged");
});

test("the stub of ckan.toast is faithful: without our escaping it WOULD inject (why we escape)", () => {
    const w = page();

    w.window.ckan.toast({ type: "danger", title: EVIL, message: "x" });

    assert.strictEqual(injected(w), 1);
});

test("ckan.toast: texts with quotes stay readable; a lone title becomes the body; empty shows nothing", () => {
    const w = page();

    notify.error({ message: "You can't upload more files" });
    assert.strictEqual(w.window.document.querySelector(".toast-body").textContent, "You can't upload more files");

    notify.error({ title: "only a title" });
    assert.strictEqual(w.toasts.at(-1).message, "only a title");
    assert.strictEqual(w.toasts.at(-1).title, "");

    const before = w.toasts.length;
    notify.error({});
    notify.error();
    notify.error({ title: null, message: undefined });
    assert.strictEqual(w.toasts.length, before);
});

test("ckan.toast gets the contextual type, the delay and the position", () => {
    const w = page();
    const calls = [];
    w.window.ckan.toast = (opts) => calls.push(opts);

    notify.error({ message: "e" });
    notify.success({ message: "s" });
    notify.warning({ message: "w" });

    assert.deepStrictEqual(calls.map((c) => c.type), ["danger", "success", "warning"]);
    assert.ok(calls.every((c) => c.delay === 7000 && c.position === "bottom-right"));
});

// ---- CKAN 2.11: the fallback --------------------------------------------------

test("without ckan.toast the fallback builds a Bootstrap toast", () => {
    const w = page({ ckanToast: false });

    assert.strictEqual(notify.usesCkanToast(), false);
    notify.error({ title: "Title", message: "Message" });
    notify.success({ message: "Done" });

    const toasts = [...w.window.document.querySelectorAll("#fuw-toasts .toast")];
    assert.strictEqual(toasts.length, 2);
    assert.ok(toasts[0].classList.contains("text-bg-danger"));
    assert.ok(toasts[0].classList.contains("show"), "visible without Bootstrap's JS");
    assert.strictEqual(toasts[0].getAttribute("role"), "alert");
    assert.strictEqual(toasts[0].querySelector("strong").textContent, "Title");
    assert.ok(toasts[0].textContent.includes("Message"));
    assert.ok(toasts[1].classList.contains("text-bg-success"));
    assert.strictEqual(toasts[1].getAttribute("role"), "status");
    assert.strictEqual(toasts[1].querySelector("strong"), null, "no title: no heading");

    const holder = w.window.document.getElementById("fuw-toasts");
    assert.strictEqual(holder.getAttribute("aria-live"), "polite");
    assert.strictEqual(w.window.document.querySelectorAll("#fuw-toasts").length, 1, "one container");
});

test("the fallback cannot be injected: textContent only", () => {
    const w = page({ ckanToast: false });

    notify.error({ title: EVIL, message: `${EVIL} is not allowed` });
    notify.warning({ title: "<script>x</script>", message: "<b>bold</b>" });

    assert.strictEqual(injected(w), 0);
    assert.strictEqual(w.window.document.querySelectorAll("#fuw-toasts b").length, 0);
    const [first, second] = w.window.document.querySelectorAll("#fuw-toasts .toast");
    assert.strictEqual(first.querySelector("strong").textContent, EVIL, "shown as text, not mangled by escaping");
    assert.ok(second.textContent.includes("<b>bold</b>"));
});

test("the fallback toast disappears after the delay and by the close button", async () => {
    const w = page({ ckanToast: false });
    notify.options.delay = 20;

    notify.error({ message: "bye" });
    notify.error({ message: "closed by the user" });
    const count = () => w.window.document.querySelectorAll("#fuw-toasts .toast").length;
    assert.strictEqual(count(), 2);

    w.window.document.querySelectorAll("#fuw-toasts .btn-close")[1].click();
    assert.strictEqual(count(), 1, "the close button removes it at once");

    await sleep(60);
    assert.strictEqual(count(), 0, "the other one is removed after the delay");
});

test("the close button is readable on a warning (dark text)", () => {
    const w = page({ ckanToast: false });

    notify.warning({ message: "w" });
    notify.error({ message: "e" });

    const [warning, error] = w.window.document.querySelectorAll("#fuw-toasts .btn-close");
    assert.ok(!warning.classList.contains("btn-close-white"));
    assert.ok(error.classList.contains("btn-close-white"));
});

// ---- through the widget ---------------------------------------------------------

for (const [name, ckanToast] of [["ckan.toast", true], ["the fallback", false]]) {
    test(`end to end with ${name}: a rejected file name is shown as text, not as markup`, async () => {
        const w = await setup({ accept: "image/*", ckanToast });

        w.mod._addLocalFiles([w.makeFile(EVIL, "application/x-msdownload")]);

        assert.strictEqual(injected(w), 0);
        assert.ok(w.window.document.body.textContent.includes(EVIL), "the user still sees the name");
        assert.ok(w.window.document.body.textContent.includes("This type of file is not allowed."));
    });

    test(`end to end with ${name}: upload result, duplicate URL and API reasons are safe`, async () => {
        const w = await setup({ ckanToast });
        const [fileAdapter] = w.adapters;

        w.mod.urlInput.prop("disabled", false).val("https://e.org/<b>x</b>");
        w.mod._onUrlImport(new w.window.Event("click"));
        w.mod.urlInput.val("https://e.org/<b>x</b>");
        w.mod._onUrlImport(new w.window.Event("click")); // duplicate

        w.mod._addLocalFiles([w.makeFile("a.txt")]);
        w.root.find(".file-tile--file-upload").last().trigger("click");
        fileAdapter.dispatchEvent(new CustomEvent("finish", {
            detail: { file: fileAdapter.uploads[0], result: { id: "n", name: EVIL, size: 1, content_type: "text/plain" } },
        }));

        w.mod._addLocalFiles([w.makeFile("b.txt")]);
        w.root.find(".file-tile--file-upload").last().trigger("click");
        fileAdapter.dispatchEvent(new CustomEvent("fail", {
            detail: { file: fileAdapter.uploads[1], reasons: { upload: EVIL } },
        }));
        await settle();

        assert.strictEqual(injected(w), 0);
        assert.strictEqual(w.window.document.querySelectorAll("b").length, 0);
    });
}
