import assert from "node:assert";
import { test } from "vitest";
import { setup } from "./harness.js";

const openGallery = async (w) => {
    w.root.find(".btn-media-input").trigger("click");
    await w.settle();
};

const items = (w) => w.root.find("li.fuw-selected-file");
// a Node array: jQuery runs in the realm of the page
const names = (w) => Array.from(items(w), (el) => el.getAttribute("fuw-file-name"));

// a fake server: filters by `q` and pages by `start`/`rows` like files_file_scan
const galleryApi = (files) => (action, query) => {
    if (action !== "files_file_scan") {
        return { result: {} };
    }

    const params = new URLSearchParams(query);
    const q = (params.get("q") || "").toLowerCase();
    const start = Number(params.get("start") || 0);
    const rows = Number(params.get("rows") || 10);
    const found = files.filter((f) => f.name.toLowerCase().includes(q));

    return { result: { count: found.length, results: found.slice(start, start + rows) } };
};

const search = async (w, value) => {
    w.mod.fileSearchInput.val(value).trigger("input");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await w.settle();
};

const scans = (w) => w.calls.filter((c) => c.action === "files_file_scan");

const media = (n) =>
    Array.from({ length: n }, (_v, i) => ({
        id: `id-${i}`,
        name: `file-${i}.txt`,
        size: 100,
        content_type: "text/plain",
    }));

test("local files are listed and escaped, not interpreted as HTML", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile('"><img src=x onerror=alert(1)>.txt')]);

    assert.strictEqual(w.root.find("img").length, 0);
    assert.strictEqual(items(w).length, 1);
    assert.strictEqual(names(w)[0], '"><img src=x onerror=alert(1)>.txt');
});

test("media gallery names are escaped", async () => {
    const w = await setup({
        api: galleryApi([{ id: "1", name: "<b>x</b>.txt", size: 1, content_type: "text/plain" }]),
    });
    await openGallery(w);

    assert.strictEqual(w.root.find(".fuw-media-input--files b").length, 0);
    assert.strictEqual(w.root.find("li.files--file-item").length, 1);
});

test("gallery search is done by the server and highlights the match", async () => {
    const w = await setup({
        options: { searchDelay: 0 },
        api: galleryApi([
            { id: "1", name: "a(b).txt", size: 1, content_type: "text/plain" },
            { id: "2", name: "amp&co.txt", size: 1, content_type: "text/plain" },
        ]),
    });
    await openGallery(w);
    const visible = () => w.root.find("li.files--file-item");

    await search(w, "(");
    assert.strictEqual(visible().length, 1);
    assert.strictEqual(visible().find(".highlight").text(), "(");

    // "amp" must not match inside the &amp; entity of the escaped name
    await search(w, "amp");
    assert.strictEqual(visible().length, 1);
    assert.strictEqual(visible().find(".file-name").text(), "amp&co.txt");

    await search(w, "nothing");
    assert.strictEqual(visible().length, 0);
    assert.ok(!w.root.find(".fuw-media-input--empty").hasClass("hidden"));
    assert.ok(w.root.find(".fuw-media-input--files").hasClass("hidden"));

    // the query reaches the server as typed
    assert.strictEqual(new URLSearchParams(scans(w).pop().query).get("q"), "nothing");
});

test("typing is debounced: one request after the last keystroke", async () => {
    const w = await setup({ options: { searchDelay: 20 }, api: galleryApi(media(3)) });
    await openGallery(w);

    for (const value of ["f", "fi", "file-1"]) {
        w.mod.fileSearchInput.val(value).trigger("input");
    }
    assert.strictEqual(scans(w).length, 1, "nothing is sent while typing");

    await new Promise((resolve) => setTimeout(resolve, 40));
    await w.settle();

    assert.strictEqual(scans(w).length, 2);
    assert.strictEqual(new URLSearchParams(scans(w)[1].query).get("q"), "file-1");
    assert.strictEqual(w.root.find("li.files--file-item").length, 1);
});

test("a request that never answers does not block a newer search", async () => {
    const w = await setup({
        options: { searchDelay: 0 },
        api: (action, query) => {
            if (action !== "files_file_scan") {
                return { result: {} };
            }
            const q = new URLSearchParams(query).get("q");

            return q === "old" ? { pending: true } : galleryApi(media(2))(action, query);
        },
    });
    await openGallery(w);

    await search(w, "old");
    await search(w, "file-0");
    assert.strictEqual(w.root.find("li.files--file-item").length, 1);
});

test("load more appends the next page until everything is shown", async () => {
    const w = await setup({ options: { galleryPageSize: 2 }, api: galleryApi(media(5)) });
    const more = () => w.root.find(".fuw-media-input--more");
    const count = () => w.root.find("li.files--file-item").length;
    const click = async () => {
        more().trigger("click");
        await w.settle();
    };

    await openGallery(w);
    assert.strictEqual(count(), 2);
    assert.ok(!more().hasClass("hidden"));

    await click();
    assert.strictEqual(count(), 4);

    await click();
    assert.strictEqual(count(), 5);
    assert.ok(more().hasClass("hidden"));
    assert.deepStrictEqual(
        scans(w).map((c) => new URLSearchParams(c.query).get("start")),
        ["0", "2", "4"]
    );
});

test("the checked files survive loading more, but not a new search", async () => {
    const w = await setup({ options: { galleryPageSize: 2, searchDelay: 0 }, api: galleryApi(media(5)) });
    await openGallery(w);

    w.root.find("li.files--file-item input").first().prop("checked", true).trigger("change");
    w.root.find(".fuw-media-input--more").trigger("click");
    await w.settle();
    assert.strictEqual(w.root.find("li.files--file-item input:checked").length, 1);

    await search(w, "file-3");
    assert.strictEqual(w.root.find("li.files--file-item input:checked").length, 0);
    assert.strictEqual(w.root.find(".fuw-media-select-btn span").text(), "0");
});

test("several media files can be checked and selected up to the limit", async () => {
    const w = await setup({ options: { maxFiles: 3 }, api: galleryApi(media(5)) });
    await openGallery(w);
    const boxes = w.root.find("li.files--file-item input");

    boxes.eq(0).prop("checked", true).trigger("change");
    boxes.eq(1).prop("checked", true).trigger("change");
    boxes.eq(2).prop("checked", true).trigger("change");
    assert.strictEqual(w.toasts.length, 0, "no error while under the limit");
    assert.strictEqual(w.mod._countSelectedMediaFiles(), 3);
    // only the media footer is toggled, not other footers
    assert.ok(!w.root.find(".modal-footer--media").hasClass("hidden"));

    boxes.eq(3).prop("checked", true).trigger("change");
    assert.strictEqual(w.toasts.length, 1);
    assert.strictEqual(boxes.eq(3).prop("checked"), false);

    w.root.find(".fuw-media-select-btn").trigger("click");
    assert.strictEqual(items(w).length, 3);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "id-0,id-1,id-2");
});

test("remove deletes only the clicked file, even with equal names", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("same.txt", "text/plain", 1), w.makeFile("same.txt", "text/plain", 2)]);
    assert.strictEqual(items(w).length, 2);

    items(w).eq(0).find(".file-tile--file-remove").trigger("click");
    assert.strictEqual(items(w).length, 1);
    assert.strictEqual(w.mod.state.items.filter((i) => i.file).length, 1);
});

test("selecting the same local file twice is rejected", async () => {
    const w = await setup();
    const file = w.makeFile("a.txt");
    w.mod._addLocalFiles([file]);
    w.mod._addLocalFiles([file]);

    assert.strictEqual(items(w).length, 1);
    assert.strictEqual(w.mod.state.items.filter((i) => i.file).length, 1);
    assert.strictEqual(w.toasts.at(-1).level, "error");
});

test("accept is enforced for dropped/selected files", async () => {
    const w = await setup({ accept: "image/*,.pdf" });
    w.mod._addLocalFiles([
        w.makeFile("a.png", "image/png"),
        w.makeFile("b.PDF", ""),
        w.makeFile("c.exe", "application/x-msdownload"),
    ]);

    assert.deepStrictEqual(names(w), ["a.png", "b.PDF"]);
    assert.strictEqual(w.toasts.length, 1);
});

test("file limit is enforced for batches", async () => {
    const w = await setup({ options: { maxFiles: 2 } });
    w.mod._addLocalFiles([w.makeFile("a"), w.makeFile("b"), w.makeFile("c")]);
    assert.strictEqual(items(w).length, 0);

    w.mod._addLocalFiles([w.makeFile("a"), w.makeFile("b")]);
    assert.strictEqual(items(w).length, 2);

    const e = new w.window.Event("click", { cancelable: true });
    assert.strictEqual(w.mod._isFileNumLimitReached(e), true);
    assert.strictEqual(e.defaultPrevented, true);
});

test("upload uses the right adapter, is not started twice and updates the value", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);

    items(w).find(".file-tile--file-upload").trigger("click");
    items(w).find(".file-tile--file-upload").trigger("click");
    w.root.find(".fuw-upload-all-btn").trigger("click");
    assert.strictEqual(w.adapters.length, 1);

    const adapter = w.lastAdapter();
    assert.strictEqual(adapter.kind, "Standard");
    assert.strictEqual(adapter.settings.uploadAction, "file_widget_file_create");
    assert.strictEqual(adapter.uploads.length, 1);

    adapter.emit("finish", { result: { id: "real-id", name: "a.txt", size: 10, content_type: "text/plain" } });
    await w.settle();

    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-id");
    assert.strictEqual(items(w).attr("fuw-file-uploaded"), "true");
    assert.strictEqual(w.mod.state.items.filter((i) => i.file).length, 0);
    assert.strictEqual(items(w).find("progress").length, 0, "the progress is removed");
});

test("a URL is uploaded with the link action", async () => {
    const w = await setup();
    w.mod.urlInput.prop("disabled", false).val("https://example.com/a.csv");
    w.mod._onUrlImport(new w.window.Event("click"));

    items(w).find(".file-tile--file-upload").trigger("click");

    assert.strictEqual(w.lastAdapter().kind, "Standard");
    assert.strictEqual(w.lastAdapter().settings.uploadAction, "file_widget_link_create");
    assert.strictEqual(w.lastAdapter().uploads[0].name, "https://example.com/a.csv");
});

test("upload progress is a native <progress> that follows the adapter events", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt"), w.makeFile("b.txt")]);

    items(w).eq(0).find(".file-tile--file-upload").trigger("click");
    const bar = items(w).eq(0).find(".fuw-selected-files--progress progress")[0];
    assert.ok(bar, "a progress element is added to the uploaded item");
    assert.strictEqual(bar.value, 0);
    assert.strictEqual(bar.getAttribute("aria-label"), "Upload progress of a.txt");
    assert.strictEqual(items(w).eq(1).find("progress").length, 0, "the other item has none");

    const adapter = w.lastAdapter();
    adapter.emit("progress", { loaded: 5, total: 10 });
    assert.strictEqual(bar.value, 0.5);

    // an unknown total doesn't move it
    adapter.emit("progress", { loaded: 7, total: 0 });
    assert.strictEqual(bar.value, 0.5);

    adapter.emit("fail");
    await w.settle();
    assert.strictEqual(items(w).find("progress").length, 0, "a failed upload removes it too");
});

test("failed upload can be retried and tolerates missing reasons", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);

    items(w).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("fail");
    await w.settle();

    assert.strictEqual(items(w).attr("fuw-file-uploading"), "false");
    assert.ok(!items(w).find(".file-tile--file-upload").hasClass("hidden"), "the upload button is back");
    items(w).find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(w.adapters.length, 2);
});

test("URL import: Enter does not submit the form; duplicates rejected", async () => {
    const w = await setup();
    const input = w.mod.urlInput;
    input.prop("disabled", false).val("https://example.com/a.csv");

    const enter = new w.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    input[0].dispatchEvent(enter);
    assert.strictEqual(enter.defaultPrevented, true);
    assert.deepStrictEqual(names(w), ["https://example.com/a.csv"]);

    input.val("https://example.com/a.csv");
    w.mod._onUrlImport(new w.window.Event("click"));
    assert.strictEqual(items(w).length, 1);
});

test("form submit is blocked while files are not uploaded", async () => {
    const w = await setup();
    const submit = () => {
        const ev = new w.window.Event("submit", { cancelable: true, bubbles: true });
        w.window.document.getElementById("f").dispatchEvent(ev);
        return ev.defaultPrevented;
    };

    assert.strictEqual(submit(), false);
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    assert.strictEqual(submit(), true);
    assert.strictEqual(w.toasts.at(-1).level, "warning");

    w.root.find(".fuw-discard-btn").trigger("click");
    assert.strictEqual(items(w).length, 0);
    assert.strictEqual(submit(), false);
});

test("initial value is restored; missing files are dropped, other errors keep the id", async () => {
    const w = await setup({
        value: "ok, gone ,broken,ok",
        api: (action, query) => {
            if (action !== "files_file_show") return { result: { results: [] } };
            if (query.includes("gone")) return { error: { message: "Not found: file" } };
            if (query.includes("broken")) return { error: { message: "Server error" } };
            return { result: { id: "ok", name: "ok.txt", size: 5, content_type: "text/plain" } };
        },
    });

    assert.deepStrictEqual(names(w), ["ok.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "ok,broken");
});

test("ids still being restored survive an upload that finishes meanwhile", async () => {
    const w = await setup({
        value: "old",
        api: (action) => (action === "files_file_show" ? { pending: true } : { result: { results: [] } }),
    });
    w.mod._addLocalFiles([w.makeFile("a.txt")]);

    items(w).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("finish", { result: { id: "new", name: "a.txt", size: 1, content_type: "text/plain" } });
    await w.settle();

    assert.strictEqual(w.root.find(".fuw-value-input").val(), "new,old");
});

test("the gallery is not requested on page load, only on the first opening", async () => {
    const w = await setup({ api: galleryApi(media(2)) });
    const scans = () => w.calls.filter((c) => c.action === "files_file_scan").length;

    assert.strictEqual(scans(), 0);

    await openGallery(w);
    assert.strictEqual(scans(), 1);
    assert.strictEqual(w.root.find("li.files--file-item").length, 2);

    w.root.find(".fuw-cancel-btn").trigger("click");
    await openGallery(w);
    assert.strictEqual(scans(), 1, "opened again without changes: no new request");
});

test("the gallery is reloaded after an upload", async () => {
    const w = await setup({ api: galleryApi(media(1)) });
    await openGallery(w);
    w.root.find(".fuw-cancel-btn").trigger("click");

    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    items(w).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("finish", { result: { id: "n", name: "a.txt", size: 1, content_type: "text/plain" } });
    await w.settle();
    w.root.find(".fuw-close-selected-btn").trigger("click");

    await openGallery(w);
    assert.strictEqual(w.calls.filter((c) => c.action === "files_file_scan").length, 2);
});

test("a failed gallery request is retried on the next opening", async () => {
    let fail = true;
    const w = await setup({
        api: (action) =>
            action !== "files_file_scan"
                ? { result: {} }
                : fail
                  ? { error: { message: "boom" } }
                  : { result: { count: 1, results: media(1) } },
    });

    await openGallery(w);
    assert.deepStrictEqual(w.toasts.map((t) => t.message), ["boom"]);

    fail = false;
    w.root.find(".fuw-cancel-btn").trigger("click");
    await openGallery(w);
    assert.strictEqual(w.root.find("li.files--file-item").length, 1);
});

test("disableMedia/disableUrl do not break init and never request the gallery", async () => {
    const w = await setup({ options: { disableMedia: true, disableUrl: true } });
    w.root.find(".btn-media-input").trigger("click");
    await w.settle();
    assert.strictEqual(w.calls.filter((c) => c.action === "files_file_scan").length, 0);
});

test("the document drop guard is bound once, however many widgets are on the page", async () => {
    const w = await setup();
    const body = w.window.document.body;
    const original = body.addEventListener.bind(body);
    const bound = [];
    body.addEventListener = (name, ...rest) => {
        bound.push(name);
        return original(name, ...rest);
    };

    await w.addWidget();
    await w.addWidget();
    assert.deepStrictEqual(bound, [], "later widgets must not bind it again");

    const ev = new w.window.Event("drop", { cancelable: true, bubbles: true });
    body.dispatchEvent(ev);
    assert.strictEqual(ev.defaultPrevented, true, "the guard from the first widget works");
});

test("widgets on one page keep separate state", async () => {
    const a = await setup();
    const b = await a.addWidget();

    a.mod._addLocalFiles([a.makeFile("one.txt")]);
    assert.strictEqual(a.mod.state.count(), 1);
    assert.strictEqual(b.state.count(), 0);
    assert.notStrictEqual(a.mod.progress, b.progress);
});

const paste = (w, { files = [], text = "", target } = {}) => {
    const ev = new w.window.Event("paste", { cancelable: true, bubbles: true });
    ev.clipboardData = { files, getData: () => text };
    (target || w.root.find(".fuw-main-window")[0]).dispatchEvent(ev);

    return ev;
};

test("pasted image gets a unique name and is added as a file", async () => {
    const w = await setup();
    const ev = paste(w, { files: [w.makeFile("image.png", "image/png"), w.makeFile("image.png", "image/png", 20)] });

    assert.ok(ev.defaultPrevented);
    const added = names(w);
    assert.strictEqual(added.length, 2);
    assert.match(added[0], /^pasted-\d{8}-\d{6}\.png$/);
    assert.match(added[1], /^pasted-\d{8}-\d{6}-2\.png$/);
});

test("pasted file keeps its name; accept is enforced", async () => {
    const w = await setup({ accept: ".csv" });
    paste(w, { files: [w.makeFile("a.csv", "text/csv"), w.makeFile("b.exe", "application/x-msdownload")] });

    assert.deepStrictEqual(names(w), ["a.csv"]);
});

test("pasted URL is added as a URL item; other text is ignored", async () => {
    const w = await setup();
    const ev = paste(w, { text: " https://example.com/data.csv\n" });

    assert.ok(ev.defaultPrevented);
    assert.deepStrictEqual(names(w), ["https://example.com/data.csv"]);

    for (const text of ["hello", "javascript:alert(1)", "https://a.com https://b.com", ""]) {
        assert.ok(!paste(w, { text }).defaultPrevented, text);
    }
    assert.strictEqual(names(w).length, 1);
});

test("text pasted into an input is not intercepted; disableUrl is respected", async () => {
    const w = await setup();
    const ev = paste(w, { text: "https://example.com/x", target: w.mod.urlInput[0] });

    assert.ok(!ev.defaultPrevented);
    assert.strictEqual(names(w).length, 0);

    const off = await setup({ options: { disableUrl: true } });
    paste(off, { text: "https://example.com/x" });
    assert.strictEqual(names(off).length, 0);
});

test("paste respects the file limit", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    paste(w, { text: "https://example.com/1" });
    paste(w, { text: "https://example.com/2" });
    paste(w, { files: [w.makeFile("x.txt")] });

    assert.strictEqual(names(w).length, 1);
    assert.ok(w.toasts.length >= 2);
});

test("upload failure reasons that are lists or objects are readable", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    items(w).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("fail", { reasons: { upload: [{ type: ["not allowed"] }], name: ["bad"] } });
    await w.settle();
    const text = w.toasts.map((t) => t.message).join("|");

    assert.ok(!text.includes("[object Object]"));
    assert.match(text, /upload: type: not allowed/);
    assert.match(text, /name: bad/);
});

test("messages are strings: the module uses ckan.i18n._, not the Jed translate object", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    items(w).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("fail");
    await w.settle();

    assert.ok(w.toasts.length >= 1);
    w.toasts.forEach((t) => assert.ok(!String(t.message).includes("[object Object]")));
    assert.match(w.toasts[0].message, /error occurred/);
});

// ---- accessibility ----

const active = (w) => w.window.document.activeElement;
const status = (w) => w.root.find(".fuw-status").text().replace(/ /g, "");

test("switching windows moves the focus", async () => {
    const w = await setup({ api: galleryApi(media(2)) });
    w.root.find(".btn-url-input").trigger("click");
    assert.strictEqual(active(w), w.root.find(".fuw-url-input input")[0]);

    w.root.find(".fuw-cancel-btn").trigger("click");
    assert.strictEqual(active(w), w.root.find(".btn-url-input")[0]);

    await openGallery(w);
    assert.strictEqual(active(w), w.root.find(".fuw-media-input--search")[0]);

    w.root.find(".fuw-cancel-btn").trigger("click");
    assert.strictEqual(active(w), w.root.find(".btn-media-input")[0]);
});

test("the list of selected files takes the focus and gives it back", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);

    assert.strictEqual(active(w), w.root.find(".fuw-close-selected-btn")[0]);
    // the window under the list can't be reached
    assert.ok(w.root.find(".modal-content").first().prop("inert"));

    w.root.find(".fuw-close-selected-btn").trigger("click");
    assert.ok(!w.root.find(".modal-content").first().prop("inert"));
    assert.strictEqual(active(w), w.root.find(".fuw-open-selected-btn")[0]);

    w.root.find(".fuw-open-selected-btn").trigger("click");
    assert.strictEqual(active(w), w.root.find(".fuw-close-selected-btn")[0]);
});

test("Tab is kept inside of the visible window", async () => {
    const w = await setup();
    const tab = (shiftKey) => {
        const e = new w.window.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
        w.root.find(".modal")[0].dispatchEvent(e);
        return e.defaultPrevented;
    };
    const buttons = w.root.find(".fuw-main-window button").get();

    buttons[buttons.length - 1].focus();
    assert.ok(tab(false));
    assert.strictEqual(active(w), w.mod._focusableElements()[0]);

    assert.ok(tab(true));
    assert.strictEqual(active(w), buttons[buttons.length - 1]);

    // in the middle the browser decides
    buttons[0].focus();
    w.mod._focusableElements()[1].focus();
    assert.ok(!tab(false));
});

test("toasts and changes are announced in the live region", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt"), w.makeFile("a.txt")]);
    assert.match(status(w), /File has already been selected/);

    w.mod._addLocalFiles([w.makeFile("b.txt")]);
    assert.strictEqual(status(w), "Selected files: 2");

    // the same text again changes the content, so it's read again
    const before = w.root.find(".fuw-status").text();
    w.mod._announce("Selected files: 2");
    assert.notStrictEqual(w.root.find(".fuw-status").text(), before);
});

test("the gallery announces the number of files", async () => {
    const w = await setup({ options: { searchDelay: 0 }, api: galleryApi(media(3)) });
    await openGallery(w);
    assert.strictEqual(status(w), "Files found: 3");

    await search(w, "zzz");
    assert.strictEqual(status(w), "No files found");
});

test("Browse files is a button that opens the file dialog", async () => {
    const w = await setup();
    let opened = 0;
    w.root.find('input[type="file"]')[0].addEventListener("click", () => opened++);

    w.root.find(".btn-file-input").trigger("click");
    assert.strictEqual(opened, 1);
});

test("maxSize rejects files that are too large", async () => {
    const w = await setup({ options: { maxSize: 1024 } });
    w.mod._addLocalFiles([w.makeFile("big.txt", "text/plain", 2048), w.makeFile("ok.txt")]);

    assert.deepStrictEqual(names(w), ["ok.txt"]);
    assert.ok(w.toasts.some((t) => /too large.*1 KB/.test(t.message)));
});

test("the counter on the Upload button follows the uploaded files", async () => {
    const w = await setup();
    const counter = () => w.root.find(".fuw-uploaded-files-counter");
    assert.ok(counter().hasClass("hidden"));

    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    items(w).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("finish", { result: { id: "x1", name: "a.txt", size: 1, content_type: "text/plain" } });
    await w.settle();

    assert.ok(!counter().hasClass("hidden"));
    assert.strictEqual(counter().text(), "1");

    items(w).find(".file-tile--file-remove").trigger("click");
    assert.ok(counter().hasClass("hidden"));
});

test("the saved files are restored and counted on page load", async () => {
    // `_` of CKAN throws on a placeholder without a value: initialize must survive it
    const w = await setup({
        value: "a1,a2",
        api: (_action, q) => {
            const id = new URLSearchParams(q).get("id");

            return { result: { id, name: `${id}.pdf`, size: 5, content_type: "application/pdf" } };
        },
    });

    assert.strictEqual(w.root.find(".fuw-uploaded-files-counter").text(), "2");
    assert.ok(!w.root.find(".fuw-uploaded-files-counter").hasClass("hidden"));
    assert.deepStrictEqual(names(w), ["a1.pdf", "a2.pdf"]);
    assert.strictEqual(status(w), "Selected files: 2");
});

test("messages with values work with the formatting of CKAN", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    w.mod._showLimitError();
    assert.ok(w.toasts.some((t) => /maximum number of files \(1\)/.test(t.message)));
});

// ---- single file mode (maxFiles: 1) ----------------------------------

/** The latest upload is finished with this ID */
const finish = async (w, id, name = "x") => {
    w.lastAdapter().emit("finish", { result: { id, name, size: 5, content_type: "text/plain" } });
    await w.settle();
};

test("single file: a selected file is uploaded right away", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    assert.ok(w.root.hasClass("fuw-single"));

    w.mod._addLocalFiles([w.makeFile("a.txt")]);

    assert.strictEqual(w.adapters.length, 1);
    assert.strictEqual(w.lastAdapter().uploads.length, 1);
    assert.strictEqual(w.mod.state.items[0].uploading, true);
});

test("single file: a new file replaces the saved one", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    await finish(w, "real-1");
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-1");

    w.mod._addLocalFiles([w.makeFile("b.txt")]);

    // the saved file stays until the new one is uploaded
    assert.deepStrictEqual(names(w), ["a.txt", "b.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-1");

    await finish(w, "real-2");
    assert.deepStrictEqual(names(w), ["b.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-2");
    assert.ok(!w.toasts.some((t) => /maximum number/.test(t.message)));
});

test("single file: a failed upload doesn't remove the saved file", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    await finish(w, "real-1");

    w.mod._addLocalFiles([w.makeFile("b.txt")]);
    w.lastAdapter().emit("fail", { reasons: { upload: ["bad"] } });
    await w.settle();

    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-1");

    // the next file replaces the failed attempt, not the saved file
    w.mod._addLocalFiles([w.makeFile("c.txt")]);
    assert.deepStrictEqual(names(w), ["a.txt", "c.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-1");
});

test("single file: a duplicate doesn't remove the current file", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    const file = w.makeFile("a.txt");
    w.mod._addLocalFiles([file]);
    await finish(w, "real-1");

    w.mod._registerItem({ id: "real-1", name: "a.txt", size: 5, type: "media", uploaded: true });

    assert.deepStrictEqual(names(w), ["a.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-1");
});

test("single file: a file from the gallery replaces the current one", async () => {
    const w = await setup({ options: { maxFiles: 1 }, api: galleryApi(media(3)) });
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    await finish(w, "real-1");

    await openGallery(w);
    const boxes = w.root.find(".files--file-item input");
    boxes.eq(0).prop("checked", true).trigger("change");
    boxes.eq(1).prop("checked", true).trigger("change");

    // only the last choice stays
    assert.strictEqual(w.root.find(".files--file-item input:checked").length, 1);

    w.root.find(".fuw-media-select-btn").trigger("click");

    assert.deepStrictEqual(names(w), ["file-1.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "id-1");
    assert.ok(!w.root.find(".fuw-selected-files").is(":not(.hidden)"));
});

test("single file: the saved value is replaced by a new file", async () => {
    const w = await setup({
        options: { maxFiles: 1 },
        value: "old",
        api: () => ({ result: { id: "old", name: "old.txt", size: 5, content_type: "text/plain" } }),
    });
    assert.deepStrictEqual(names(w), ["old.txt"]);

    w.mod._addLocalFiles([w.makeFile("new.txt")]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "old");

    await finish(w, "real");
    assert.deepStrictEqual(names(w), ["new.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real");
});

test("single file: the value that is still loading doesn't come back", async () => {
    // the response of the API is only read after the user has picked a file
    const w = await setup({
        options: { maxFiles: 1 },
        value: "old",
        api: () => ({ result: { id: "old", name: "old.txt", size: 5, content_type: "text/plain" } }),
    });
    w.mod.state.startRestore(["late"]);
    w.mod._addLocalFiles([w.makeFile("new.txt")]);

    // still the value of the field while the new file is being uploaded
    assert.ok(w.mod.state.restoring.has("late"));

    await finish(w, "real");
    assert.ok(!w.mod.state.restoring.has("late"));
    assert.deepStrictEqual(names(w), ["new.txt"]);
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real");
});

test("teardown of a widget that didn't initialize doesn't throw", async () => {
    const w = await setup();
    const broken = Object.create(Object.getPrototypeOf(w.mod));

    assert.doesNotThrow(() => broken.teardown());
});

test("incomplete multipart uploads are not offered in the gallery", async () => {
    const files = media(3);
    files[1].storage_data = { multipart: true, uploaded: 0 };
    const w = await setup({ api: galleryApi(files) });
    await openGallery(w);

    const ids = Array.from(w.root.find("li.files--file-item"), (el) => el.getAttribute("fuw-file-id"));
    assert.deepStrictEqual(ids, ["id-0", "id-2"]);
});

test("a gallery page of only incomplete uploads is empty, but the next page can be loaded", async () => {
    const files = media(3).map((f, i) => (i < 2 ? { ...f, storage_data: { multipart: true } } : f));
    const w = await setup({ options: { galleryPageSize: 2 }, api: galleryApi(files) });
    await openGallery(w);

    assert.ok(!w.root.find(".fuw-media-input--empty").hasClass("hidden"));
    assert.ok(!w.root.find(".fuw-media-input--more").hasClass("hidden"));

    w.root.find(".fuw-media-input--more").trigger("click");
    await w.settle();

    // the offset counts the hidden files too
    assert.strictEqual(new URLSearchParams(scans(w).pop().query).get("start"), "2");
    assert.strictEqual(w.root.find("li.files--file-item").length, 1);
    assert.ok(w.root.find(".fuw-media-input--empty").hasClass("hidden"));
});

// ---- reordering ------------------------------------------------------

const savedFiles = (value) =>
    setup({
        value,
        api: (_action, q) => {
            const id = new URLSearchParams(q).get("id");

            return { result: { id, name: `${id}.txt`, size: 5, content_type: "text/plain" } };
        },
    });

const value = (w) => w.root.find(".fuw-value-input").val();
const handle = (w, idx) => items(w).eq(idx).find(".fuw-selected-files--handle");

const key = (w, idx, name) => {
    const e = new w.window.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
    handle(w, idx)[0].dispatchEvent(e);

    return e.defaultPrevented;
};

// jsdom has no layout: every item is 50px high, one under another
const stubLayout = (w) => {
    w.root.find(".fuw-selected-files--list")[0].getBoundingClientRect = () => ({ top: 0, bottom: 1000 });
    items(w).each((_i, el) => {
        el.getBoundingClientRect = () => {
            const top = Array.from(el.parentNode.children).indexOf(el) * 50;

            return { top, bottom: top + 50, height: 50 };
        };
    });
};

const pointer = (w, target, type, clientY) =>
    target.dispatchEvent(new w.window.MouseEvent(type, { clientY, button: 0, bubbles: true, cancelable: true }));

test("arrow keys move a file and the field value follows", async () => {
    const w = await savedFiles("a,b,c");

    assert.ok(key(w, 0, "ArrowDown"));
    assert.deepStrictEqual(names(w), ["b.txt", "a.txt", "c.txt"]);
    assert.strictEqual(value(w), "b,a,c");
    assert.strictEqual(status(w), "a.txt, position 2 of 3");
    // the moved item keeps the focus
    assert.strictEqual(active(w), handle(w, 1)[0]);

    key(w, 1, "End");
    assert.strictEqual(value(w), "b,c,a");

    key(w, 2, "Home");
    assert.strictEqual(value(w), "a,b,c");

    // nothing above the first one; other keys are not touched
    assert.ok(key(w, 0, "ArrowUp"));
    assert.ok(!key(w, 0, "x"));
    assert.strictEqual(value(w), "a,b,c");
});

test("a file is dragged by its handle to a new place", async () => {
    const w = await savedFiles("a,b,c");
    stubLayout(w);
    const doc = w.window.document;

    pointer(w, handle(w, 0)[0], "pointerdown", 25);
    assert.ok(items(w).eq(0).hasClass("fuw-dragging"));

    // below the middle of c: to the end
    pointer(w, doc, "pointermove", 130);
    assert.deepStrictEqual(names(w), ["b.txt", "c.txt", "a.txt"]);
    // the value changes only on drop
    assert.strictEqual(value(w), "a,b,c");

    // above the middle of c: between b and c
    pointer(w, doc, "pointermove", 70);
    assert.deepStrictEqual(names(w), ["b.txt", "a.txt", "c.txt"]);

    pointer(w, doc, "pointerup", 70);
    assert.strictEqual(value(w), "b,a,c");
    assert.strictEqual(w.root.find(".fuw-dragging").length, 0);

    // the drag is over: moving the pointer changes nothing
    pointer(w, doc, "pointermove", 0);
    assert.deepStrictEqual(names(w), ["b.txt", "a.txt", "c.txt"]);
});

test("a cancelled drag puts the file back", async () => {
    const w = await savedFiles("a,b,c");
    stubLayout(w);
    const doc = w.window.document;

    pointer(w, handle(w, 1)[0], "pointerdown", 75);
    pointer(w, doc, "pointermove", 0);
    assert.deepStrictEqual(names(w), ["b.txt", "a.txt", "c.txt"]);

    pointer(w, doc, "pointercancel", 0);
    assert.deepStrictEqual(names(w), ["a.txt", "b.txt", "c.txt"]);
    assert.strictEqual(value(w), "a,b,c");
});

test("files that are not uploaded can be reordered, but stay out of the value", async () => {
    const w = await savedFiles("a,b");
    w.mod._addLocalFiles([w.makeFile("local.txt")]);

    key(w, 2, "Home");
    assert.deepStrictEqual(names(w), ["local.txt", "a.txt", "b.txt"]);
    assert.deepStrictEqual(Array.from(w.mod.state.items, (i) => i.name), ["local.txt", "a.txt", "b.txt"]);
    assert.strictEqual(value(w), "a,b");
});

test("saved files keep their order however the server answers", async () => {
    const answers = {};
    const w = await setup({
        value: "a,b,c",
        api: (_action, q) => {
            const id = new URLSearchParams(q).get("id");

            return new Promise((resolve) => {
                answers[id] = () => resolve({ result: { id, name: `${id}.txt`, size: 5, content_type: "text/plain" } });
            });
        },
    });

    for (const id of ["c", "a", "b"]) {
        answers[id]();
        await w.settle();
    }

    assert.deepStrictEqual(names(w), ["a.txt", "b.txt", "c.txt"]);
    assert.strictEqual(value(w), "a,b,c");
});

test("single file: there is nothing to drag", async () => {
    const w = await setup({ options: { maxFiles: 1 } });
    w.mod._addLocalFiles([w.makeFile("a.txt")]);

    pointer(w, handle(w, 0)[0], "pointerdown", 0);
    assert.strictEqual(w.root.find(".fuw-dragging").length, 0);
});
