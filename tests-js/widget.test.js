const { test } = require("node:test");
const assert = require("node:assert");
const { setup } = require("./harness");

const openGallery = async (w) => {
    w.root.find(".btn-media-input").trigger("click");
    await w.settle();
};

const items = (w) => w.root.find("li.fuw-selected-file");
const names = (w) => items(w).map((_i, el) => el.getAttribute("fuw-file-name")).get();

const galleryApi = (files) => (action) =>
    action === "files_file_scan" ? { result: { results: files } } : { result: {} };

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

test("gallery search accepts regex characters and does not break markup", async () => {
    const w = await setup({
        api: galleryApi([
            { id: "1", name: "a(b).txt", size: 1, content_type: "text/plain" },
            { id: "2", name: "amp&co.txt", size: 1, content_type: "text/plain" },
        ]),
    });
    await openGallery(w);

    w.mod.fileSearchInput.val("(").trigger("input");
    const visible = () => w.root.find("li.files--file-item:not(.hidden)");
    assert.strictEqual(visible().length, 1);
    assert.strictEqual(visible().find(".highlight").text(), "(");

    // "amp" must not match inside the &amp; entity of the escaped name
    w.mod.fileSearchInput.val("amp").trigger("input");
    assert.strictEqual(visible().length, 1);
    assert.strictEqual(visible().find(".file-name").text(), "amp&co.txt");

    w.mod.fileSearchInput.val("nothing").trigger("input");
    assert.strictEqual(visible().length, 0);
    assert.ok(!w.root.find(".fuw-media-input--empty").hasClass("hidden"));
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
    const [fileAdapter, urlAdapter] = w.adapters;

    items(w).find(".file-tile--file-upload").trigger("click");
    items(w).find(".file-tile--file-upload").trigger("click");
    w.root.find(".fuw-upload-all-btn").trigger("click");
    assert.strictEqual(fileAdapter.uploads.length, 1);
    assert.strictEqual(urlAdapter.uploads.length, 0);

    const file = fileAdapter.uploads[0];
    fileAdapter.dispatchEvent(new CustomEvent("finish", {
        detail: { file, result: { id: "real-id", name: "a.txt", size: 10, content_type: "text/plain" } },
    }));

    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real-id");
    assert.strictEqual(items(w).attr("fuw-file-uploaded"), "true");
    assert.strictEqual(w.mod.state.items.filter((i) => i.file).length, 0);
    assert.ok(w.progress[0].destroyed);
});

test("failed upload can be retried and tolerates missing reasons", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    const [fileAdapter] = w.adapters;

    items(w).find(".file-tile--file-upload").trigger("click");
    const file = fileAdapter.uploads[0];
    fileAdapter.dispatchEvent(new CustomEvent("fail", { detail: { file } }));

    assert.strictEqual(items(w).attr("fuw-file-uploading"), "false");
    items(w).find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(fileAdapter.uploads.length, 2);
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
    const [fileAdapter] = w.adapters;

    items(w).find(".file-tile--file-upload").trigger("click");
    fileAdapter.dispatchEvent(new CustomEvent("finish", {
        detail: {
            file: fileAdapter.uploads[0],
            result: { id: "new", name: "a.txt", size: 1, content_type: "text/plain" },
        },
    }));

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
    const [fileAdapter] = w.adapters;
    items(w).find(".file-tile--file-upload").trigger("click");
    fileAdapter.dispatchEvent(new CustomEvent("finish", {
        detail: { file: fileAdapter.uploads[0], result: { id: "n", name: "a.txt", size: 1, content_type: "text/plain" } },
    }));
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
                  : { result: { results: media(1) } },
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
    assert.notStrictEqual(a.mod.progressBars, b.progressBars);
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
    const file = w.mod.state.items[0].file;
    w.adapters[0].dispatchEvent(
        new CustomEvent("fail", {
            detail: { file, reasons: { upload: [{ type: ["not allowed"] }], name: ["bad"] } },
        })
    );
    const text = w.toasts.map((t) => t.message).join("|");

    assert.ok(!text.includes("[object Object]"));
    assert.match(text, /upload: type: not allowed/);
    assert.match(text, /name: bad/);
});

test("messages are strings: the module uses ckan.i18n._, not the Jed translate object", async () => {
    const w = await setup();
    w.mod._addLocalFiles([w.makeFile("a.txt")]);
    w.adapters[0].dispatchEvent(
        new CustomEvent("fail", { detail: { file: w.mod.state.items[0].file } })
    );

    assert.ok(w.toasts.length >= 1);
    w.toasts.forEach((t) => assert.ok(!String(t.message).includes("[object Object]")));
    assert.match(w.toasts[0].message, /error occurred/);
});
