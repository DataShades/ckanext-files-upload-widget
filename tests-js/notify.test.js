const { test } = require("node:test");
const assert = require("node:assert");
const { setup, settle } = require("./harness");

const EVIL = `"><img src=x onerror=alert(1)>.txt`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const notify = (w) => w.window.fuw.notify;
const injected = (w) => w.window.document.querySelectorAll("img, script").length;

// ---- CKAN >= 2.12: ckan.toast -------------------------------------------------

test("ckan.toast is used when CKAN has it", async () => {
    const w = await setup();

    assert.strictEqual(notify(w).usesCkanToast(), true);
    notify(w).error({ title: "T", message: "M" });
    notify(w).success({ message: "ok" });
    notify(w).warning({ message: "careful" });

    assert.deepStrictEqual(w.toasts.map((t) => t.level), ["error", "success", "warning"]);
    assert.ok(w.window.document.querySelectorAll(".toast").length === 3);
    assert.ok(!w.window.document.getElementById("fuw-toasts"), "the fallback is not built");
});

test("ckan.toast: text reaches the toast escaped, so nothing is injected", async () => {
    const w = await setup();

    notify(w).error({ title: EVIL, message: `${EVIL} is not allowed` });
    notify(w).success({ title: EVIL, message: "x" });
    notify(w).warning({ title: EVIL, message: "x" });

    assert.strictEqual(injected(w), 0);
    const header = w.window.document.querySelector(".toast-header strong");
    assert.strictEqual(header.textContent, EVIL, "the name is shown as text, unchanged");
});

test("the stub of ckan.toast is faithful: without our escaping it WOULD inject (why we escape)", async () => {
    const w = await setup();

    w.window.ckan.toast({ type: "danger", title: EVIL, message: "x" });

    assert.strictEqual(injected(w), 1);
});

test("ckan.toast: texts with quotes stay readable; a lone title becomes the body; empty shows nothing", async () => {
    const w = await setup();

    notify(w).error({ message: "You can't upload more files" });
    assert.strictEqual(w.window.document.querySelector(".toast-body").textContent, "You can't upload more files");

    notify(w).error({ title: "only a title" });
    assert.strictEqual(w.toasts.at(-1).message, "only a title");
    assert.strictEqual(w.toasts.at(-1).title, "");

    const before = w.toasts.length;
    notify(w).error({});
    notify(w).error();
    notify(w).error({ title: null, message: undefined });
    assert.strictEqual(w.toasts.length, before);
});

test("ckan.toast gets the contextual type, the delay and the position", async () => {
    const w = await setup();
    const calls = [];
    w.window.ckan.toast = (opts) => calls.push(opts);

    notify(w).error({ message: "e" });
    notify(w).success({ message: "s" });
    notify(w).warning({ message: "w" });

    assert.deepStrictEqual(calls.map((c) => c.type), ["danger", "success", "warning"]);
    assert.ok(calls.every((c) => c.delay === 7000 && c.position === "bottom-right"));
});

// ---- CKAN 2.11: the fallback --------------------------------------------------

test("without ckan.toast the fallback builds a Bootstrap toast", async () => {
    const w = await setup({ ckanToast: false });

    assert.strictEqual(notify(w).usesCkanToast(), false);
    notify(w).error({ title: "Title", message: "Message" });
    notify(w).success({ message: "Done" });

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

test("the fallback cannot be injected: textContent only", async () => {
    const w = await setup({ ckanToast: false });

    notify(w).error({ title: EVIL, message: `${EVIL} is not allowed` });
    notify(w).warning({ title: "<script>x</script>", message: "<b>bold</b>" });

    assert.strictEqual(injected(w), 0);
    assert.strictEqual(w.window.document.querySelectorAll("#fuw-toasts b").length, 0);
    const [first, second] = w.window.document.querySelectorAll("#fuw-toasts .toast");
    assert.strictEqual(first.querySelector("strong").textContent, EVIL, "shown as text, not mangled by escaping");
    assert.ok(second.textContent.includes("<b>bold</b>"));
});

test("the fallback toast disappears after the delay and by the close button", async () => {
    const w = await setup({ ckanToast: false });
    notify(w).options.delay = 20;

    notify(w).error({ message: "bye" });
    notify(w).error({ message: "closed by the user" });
    const count = () => w.window.document.querySelectorAll("#fuw-toasts .toast").length;
    assert.strictEqual(count(), 2);

    w.window.document.querySelectorAll("#fuw-toasts .btn-close")[1].click();
    assert.strictEqual(count(), 1, "the close button removes it at once");

    await sleep(60);
    assert.strictEqual(count(), 0, "the other one is removed after the delay");
});

test("the close button is readable on a warning (dark text)", async () => {
    const w = await setup({ ckanToast: false });

    notify(w).warning({ message: "w" });
    notify(w).error({ message: "e" });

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
