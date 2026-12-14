// Uploads in the widget: the queue, retries, cancelling and multipart uploads.
import assert from "node:assert";
import { test } from "vitest";
import { setup } from "./harness.js";

const items = (w) => w.root.find("li.fuw-selected-file");
const item = (w, name) => items(w).filter((_i, el) => el.getAttribute("fuw-file-name") === name);
const uploading = (w) => w.adapters.filter((a) => !a.done).map((a) => (a.uploads[0] || a.resumes[0].file).name);
const status = (w, name) => item(w, name).find(".fuw-selected-files--file-status").text();
// a plain copy: the objects of the widget belong to the realm of the page
const deletes = (w) => JSON.parse(JSON.stringify(w.calls.filter((c) => c.action === "files_file_delete")));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** End the attempt of the adapter */
const finish = async (w, adapter, id) => {
    adapter.done = true;
    adapter.emit("finish", { result: { id, name: "x", size: 1, content_type: "text/plain" } });
    await w.settle();
};

const select = (w, ...names) => w.mod._addLocalFiles(names.map((name) => w.makeFile(name)));

test("Upload all sends 3 files at a time, the next one starts when one is done", async () => {
    const w = await setup();
    select(w, "a", "b", "c", "d", "e");

    w.root.find(".fuw-upload-all-btn").trigger("click");

    assert.deepStrictEqual(uploading(w), ["a", "b", "c"]);
    assert.strictEqual(status(w, "d"), "Waiting…");
    assert.strictEqual(item(w, "d").attr("fuw-file-uploading"), "true", "a waiting file can't be removed");
    assert.strictEqual(item(w, "d").find("progress").attr("value"), undefined, "an indeterminate bar while waiting");

    await finish(w, w.adapters[1], "id-b");
    assert.deepStrictEqual(uploading(w), ["a", "c", "d"]);
    assert.strictEqual(status(w, "d"), "");

    w.adapters[0].done = true;
    w.adapters[0].emit("fail", { reasons: { upload: ["bad"] } });
    await w.settle();
    assert.deepStrictEqual(uploading(w), ["c", "d", "e"], "a failure frees the slot too");
});

test("the number of parallel uploads is an option, 0 means no limit", async () => {
    let w = await setup({ options: { uploadConcurrency: 1 } });
    select(w, "a", "b");
    w.root.find(".fuw-upload-all-btn").trigger("click");
    assert.deepStrictEqual(uploading(w), ["a"]);

    w = await setup({ options: { uploadConcurrency: 0 } });
    select(w, "a", "b", "c", "d", "e");
    w.root.find(".fuw-upload-all-btn").trigger("click");
    assert.strictEqual(uploading(w).length, 5);
});

test("a failed request is retried with a growing delay, then reported", async () => {
    const w = await setup({ options: { uploadRetries: 2, retryDelay: 5 } });
    select(w, "a");
    item(w, "a").find(".file-tile--file-upload").trigger("click");

    w.lastAdapter().emit("error", { message: "" });
    await w.settle();
    assert.strictEqual(status(w, "a"), "Retrying in 1 s…");
    assert.strictEqual(item(w, "a").attr("fuw-file-uploading"), "true");
    assert.strictEqual(w.adapters.length, 1, "it waits before the next attempt");

    await sleep(10);
    assert.strictEqual(w.adapters.length, 2, "a new attempt with a new adapter");
    w.lastAdapter().emit("error", { message: "" });
    await sleep(20);
    assert.strictEqual(w.adapters.length, 3);
    assert.strictEqual(w.toasts.length, 0, "no noise while retrying");

    w.lastAdapter().emit("error", { message: "" });
    await w.settle();
    assert.strictEqual(w.adapters.length, 3, "the retries are over");
    assert.strictEqual(item(w, "a").attr("fuw-file-uploading"), "false");
    assert.match(w.toasts.at(-1).message, /Check the connection/);
});

test("a retry can succeed", async () => {
    const w = await setup({ options: { retryDelay: 1 } });
    select(w, "a");
    item(w, "a").find(".file-tile--file-upload").trigger("click");

    w.lastAdapter().emit("error", { message: "" });
    await sleep(10);
    await finish(w, w.lastAdapter(), "real");

    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real");
});

test("a refusal of the API is not retried", async () => {
    const w = await setup({ options: { retryDelay: 1 } });
    select(w, "a");
    item(w, "a").find(".file-tile--file-upload").trigger("click");

    w.lastAdapter().emit("fail", { reasons: { upload: ["Type is not allowed"] } });
    await sleep(10);

    assert.strictEqual(w.adapters.length, 1);
    assert.ok(w.toasts.some((t) => t.message === "upload: Type is not allowed"));
});

test("an upload in progress can be canceled; it can be started again", async () => {
    const w = await setup({ options: { uploadConcurrency: 1 } });
    select(w, "a", "b");
    w.root.find(".fuw-upload-all-btn").trigger("click");

    const control = item(w, "a").find(".fuw-selected-files--file-control");
    assert.ok(!control.find(".file-tile--file-cancel").hasClass("hidden"), "a cancel button while uploading");
    assert.ok(control.find(".file-tile--file-upload").hasClass("hidden"));
    assert.ok(control.find(".file-tile--file-remove").hasClass("hidden"));

    const first = w.lastAdapter();
    control.find(".file-tile--file-cancel").trigger("click");
    await w.settle();

    assert.strictEqual(item(w, "a").attr("fuw-file-uploading"), "false");
    assert.strictEqual(item(w, "a").find("progress").length, 0);
    assert.ok(control.find(".file-tile--file-cancel").hasClass("hidden"));
    assert.ok(!control.find(".file-tile--file-upload").hasClass("hidden"));
    assert.deepStrictEqual(uploading(w).slice(-1), ["b"], "the next file takes the slot");

    // the adapter of the canceled attempt is muted
    first.emit("finish", { result: { id: "late", name: "a", size: 1, content_type: "text/plain" } });
    await w.settle();
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "");

    // and the file can still be removed or uploaded
    item(w, "a").find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(item(w, "a").attr("fuw-file-uploading"), "true");
});

test("a waiting upload can be canceled and never starts", async () => {
    const w = await setup({ options: { uploadConcurrency: 1 } });
    select(w, "a", "b");
    w.root.find(".fuw-upload-all-btn").trigger("click");

    item(w, "b").find(".file-tile--file-cancel").trigger("click");
    assert.strictEqual(status(w, "b"), "");
    await finish(w, w.lastAdapter(), "id-a");

    assert.strictEqual(w.adapters.length, 1);
    assert.strictEqual(item(w, "b").attr("fuw-file-uploading"), "false");
});

test("the focus moves to the cancel button and back", async () => {
    const w = await setup();
    w.window.document.body.append(w.root[0]); // focus needs the element in the document
    select(w, "a");

    const upload = item(w, "a").find(".file-tile--file-upload")[0];
    upload.focus();
    w.$(upload).trigger("click");
    assert.strictEqual(w.window.document.activeElement, item(w, "a").find(".file-tile--file-cancel")[0]);

    item(w, "a").find(".file-tile--file-cancel").trigger("click");
    assert.strictEqual(w.window.document.activeElement, upload);
});

test("the form can't be submitted while files are waiting or uploading", async () => {
    const w = await setup({ options: { uploadConcurrency: 1 } });
    select(w, "a", "b");
    w.root.find(".fuw-upload-all-btn").trigger("click");

    const ev = new w.window.Event("submit", { cancelable: true, bubbles: true });
    w.window.document.getElementById("f").dispatchEvent(ev);
    assert.ok(ev.defaultPrevented);
});

// ---- multipart ------------------------------------------------------

const big = (w, name = "big.bin") => w.mod._addLocalFiles([w.makeFile(name, "application/octet-stream", 20)]);

test("a file from the threshold up is uploaded in parts, a smaller one at once", async () => {
    const w = await setup({ options: { multipartThreshold: 20 } });
    big(w);
    w.mod._addLocalFiles([w.makeFile("small.txt", "text/plain", 19)]);
    w.root.find(".fuw-upload-all-btn").trigger("click");

    const [multipart, standard] = w.adapters;
    assert.strictEqual(multipart.kind, "Multipart");
    assert.strictEqual(multipart.settings.uploadAction, "file_widget_multipart_start");
    assert.strictEqual(standard.kind, "Standard");
});

test("no multipart without a threshold or without the adapter", async () => {
    let w = await setup();
    big(w);
    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(w.lastAdapter().kind, "Standard");

    w = await setup({ options: { multipartThreshold: 1 }, multipart: false });
    big(w);
    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(w.lastAdapter().kind, "Standard");
});

test("a failed multipart upload resumes where it stopped, automatically and by hand", async () => {
    const w = await setup({ options: { multipartThreshold: 10, retryDelay: 1, uploadRetries: 1 } });
    big(w);
    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");

    w.lastAdapter().emit("multipartid", { id: "mp-1" });
    w.lastAdapter().emit("error", { message: "" });
    await sleep(10);

    assert.strictEqual(w.adapters.length, 2);
    assert.deepStrictEqual(w.lastAdapter().resumes.map((r) => r.id), ["mp-1"]);
    assert.strictEqual(w.lastAdapter().uploads.length, 0);

    // the retries are over, the user tries again later
    w.lastAdapter().emit("error", { message: "" });
    await w.settle();
    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");
    assert.deepStrictEqual(w.lastAdapter().resumes.map((r) => r.id), ["mp-1"]);

    await finish(w, w.lastAdapter(), "real");
    assert.strictEqual(w.root.find(".fuw-value-input").val(), "real");
    assert.ok(!w.calls.some((c) => c.action === "files_file_delete"), "the completed upload is kept");
});

test("after a refusal of the API, a multipart upload starts over", async () => {
    const w = await setup({ options: { multipartThreshold: 10 } });
    big(w);
    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");

    w.lastAdapter().emit("multipartid", { id: "mp-1" });
    w.lastAdapter().emit("fail", { reasons: { upload: ["Upload size mismatch"] } });
    await w.settle();

    assert.deepStrictEqual(deletes(w), [{ method: "POST", action: "files_file_delete", query: { id: "mp-1" } }]);

    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(w.lastAdapter().uploads.length, 1);
    assert.strictEqual(w.lastAdapter().resumes.length, 0);
});

test("a canceled multipart upload is paused and its incomplete file is removed", async () => {
    const w = await setup({ options: { multipartThreshold: 10 } });
    big(w);
    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");
    const adapter = w.lastAdapter();
    adapter.emit("multipartid", { id: "mp-1" });

    item(w, "big.bin").find(".file-tile--file-cancel").trigger("click");

    assert.strictEqual(adapter.paused.length, 1);
    assert.deepStrictEqual(deletes(w), [{ method: "POST", action: "files_file_delete", query: { id: "mp-1" } }]);

    item(w, "big.bin").find(".file-tile--file-upload").trigger("click");
    assert.strictEqual(w.lastAdapter().uploads.length, 1, "the next upload starts over");
});

/** A big file whose multipart upload failed and can be resumed: its ID is kept */
const failedMultipart = async (w, name = "big.bin") => {
    big(w, name);
    item(w, name).find(".file-tile--file-upload").trigger("click");
    w.lastAdapter().emit("multipartid", { id: "mp-1" });
    w.lastAdapter().emit("error", { message: "" });
    await w.settle();
};

test("removing a file with a resumable upload removes the incomplete upload", async () => {
    const w = await setup({ options: { multipartThreshold: 10, uploadRetries: 0 } });
    await failedMultipart(w);
    assert.deepStrictEqual(deletes(w), [], "kept for the next attempt");

    item(w, "big.bin").find(".file-tile--file-remove").trigger("click");

    assert.deepStrictEqual(deletes(w), [{ method: "POST", action: "files_file_delete", query: { id: "mp-1" } }]);
});

test("discarding the selection removes the incomplete uploads", async () => {
    const w = await setup({ options: { multipartThreshold: 10, uploadRetries: 0 } });
    await failedMultipart(w);

    w.root.find(".fuw-discard-btn").trigger("click");

    assert.deepStrictEqual(deletes(w), [{ method: "POST", action: "files_file_delete", query: { id: "mp-1" } }]);
});

test("teardown removes the incomplete uploads", async () => {
    const w = await setup({ options: { multipartThreshold: 10, uploadRetries: 0 } });
    await failedMultipart(w);

    w.mod.teardown();

    assert.deepStrictEqual(deletes(w), [{ method: "POST", action: "files_file_delete", query: { id: "mp-1" } }]);
});

test("teardown stops the uploads", async () => {
    const w = await setup({ options: { multipartThreshold: 10, uploadConcurrency: 1 } });
    big(w, "a.bin");
    big(w, "b.bin");
    w.root.find(".fuw-upload-all-btn").trigger("click");

    w.mod.teardown();
    await w.settle();

    assert.strictEqual(w.lastAdapter().paused.length, 1);
    assert.strictEqual(w.adapters.length, 1, "the waiting one never starts");
});
