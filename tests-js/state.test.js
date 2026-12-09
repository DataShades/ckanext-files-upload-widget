// The state needs no DOM at all.
import assert from "node:assert";
import { test } from "vitest";
import { Selection } from "../ckanext/files_upload_widget/assets/ts/state";

const item = (id, extra = {}) => ({ id, name: `${id}.txt`, size: 1, ...extra });

test("limits count items and the ids still being restored", () => {
    const s = new Selection({ maxFiles: 3 });
    assert.strictEqual(s.slotsLeft(), 3);

    s.add(item("a"));
    s.startRestore(["x"]);
    assert.strictEqual(s.slotsLeft(), 1);

    s.finishRestore("x");
    assert.strictEqual(s.slotsLeft(), 2);
});

test("0 means unlimited", () => {
    assert.strictEqual(new Selection({ maxFiles: 0 }).slotsLeft(), Infinity);
    assert.strictEqual(new Selection().slotsLeft(), Infinity);
});

test("duplicates: by id, by URL, by local file signature, by pending restore", () => {
    const s = new Selection();
    assert.ok(s.add(item("a", { signature: "n:1:2" })));
    assert.strictEqual(s.add(item("a")), null);
    assert.strictEqual(s.add(item("b", { signature: "n:1:2" })), null);
    assert.ok(s.add(item("c", { signature: "n:1:3" })));

    assert.ok(s.add({ id: "u1", name: "http://x/a", type: "url" }));
    assert.strictEqual(s.add({ id: "u2", name: "http://x/a", type: "url" }), null);

    s.startRestore(["r"]);
    assert.strictEqual(s.add(item("r")), null);
});

test("an item that is being uploaded cannot be removed", () => {
    const s = new Selection();
    s.add(item("a"));
    s.setUploading("a", true);
    assert.strictEqual(s.remove("a"), null);

    s.setUploading("a", false);
    assert.strictEqual(s.remove("a").id, "a");
    assert.strictEqual(s.count(), 0);
});

test("markUploaded swaps the id and drops the local file", () => {
    const s = new Selection();
    s.add(item("pseudo", { file: {}, previewUrl: "blob:x" }));
    s.setUploading("pseudo", true);

    const done = s.markUploaded("pseudo", { id: "real", size: 7 });
    assert.deepStrictEqual(
        [done.id, done.size, done.uploaded, done.uploading, done.file, done.previewUrl],
        ["real", 7, true, false, null, null],
    );
    assert.strictEqual(s.find("pseudo"), null);
    assert.strictEqual(s.markUploaded("missing", { id: "x" }), null);
});

test("ids() keeps the order; the unresolved ones keep their place from the initial value", () => {
    const s = new Selection();
    s.add(item("b", { uploaded: true }));
    s.add(item("local"));
    s.add(item("a", { uploaded: true }));
    s.startRestore(["z", "a"]);

    // z was before a in the initial value
    assert.deepStrictEqual(s.ids(), ["b", "z", "a"]);
});

test("restored items take their place from the initial value, whatever order they come in", () => {
    const s = new Selection();
    s.startRestore(["a", "b", "c", "d"]);

    for (const id of ["c", "a", "d"]) {
        s.finishRestore(id);
        s.add(item(id, { uploaded: true }));
    }
    assert.deepStrictEqual(s.items.map((i) => i.id), ["a", "c", "d"]);
    // b is not resolved yet, but stays between a and c
    assert.deepStrictEqual(s.ids(), ["a", "b", "c", "d"]);

    // new files go to the end
    s.add(item("new", { uploaded: true }));
    assert.deepStrictEqual(s.ids(), ["a", "b", "c", "d", "new"]);
});

test("reorder() follows the given ids and keeps the rest at the end", () => {
    const s = new Selection();
    ["a", "b", "c", "d"].forEach((id) => s.add(item(id, { uploaded: id !== "c" })));

    assert.strictEqual(s.reorder(["d", "unknown", "b", "a"]), true);
    assert.deepStrictEqual(s.items.map((i) => i.id), ["d", "b", "a", "c"]);
    // unsaved items are moved too, but don't get into the value
    assert.deepStrictEqual(s.ids(), ["d", "b", "a"]);

    assert.strictEqual(s.reorder(["d", "b", "a", "c"]), false);
});

test("discardUnsaved keeps saved files and the ones in progress", () => {
    const s = new Selection();
    s.add(item("saved", { uploaded: true }));
    s.add(item("busy"));
    s.add(item("idle"));
    s.setUploading("busy", true);

    assert.deepStrictEqual(s.discardUnsaved().map((i) => i.id), ["idle"]);
    assert.deepStrictEqual(s.items.map((i) => i.id), ["saved", "busy"]);
});

test("parseIds trims, drops empty and repeated ids", () => {
    assert.deepStrictEqual(Selection.parseIds(" a, b ,,a,"), ["a", "b"]);
    assert.deepStrictEqual(Selection.parseIds(""), []);
    assert.deepStrictEqual(Selection.parseIds(null), []);
});

test("isAccepted follows the HTML accept syntax", () => {
    const f = (name, type = "") => ({ name, type });
    const ok = (accept, file) => Selection.isAccepted(file, accept);

    assert.ok(ok("", f("a")));
    assert.ok(ok("*/*", f("a")));
    assert.ok(ok("image/*", f("a.png", "image/png")));
    assert.ok(!ok("image/*", f("a.txt", "text/plain")));
    assert.ok(ok(".csv, .PDF", f("a.pdf")));
    assert.ok(!ok(".csv", f("a.csv.exe")));
    assert.ok(ok("application/pdf", f("x", "application/pdf")));
    assert.ok(!ok("application/pdf", f("x", "application/zip")));
});

test("single mode always has a free slot, unless the file is being uploaded", () => {
    const s = new Selection({ maxFiles: 1 });
    assert.strictEqual(s.single, true);
    s.add({ id: "a", name: "a" });
    assert.strictEqual(s.slotsLeft(), 1);
    s.setUploading("a", true);
    assert.strictEqual(s.slotsLeft(), 0);
    assert.strictEqual(new Selection({ maxFiles: 2 }).single, false);
});

test("clear() drops everything but the files that are being uploaded", () => {
    const s = new Selection({ maxFiles: 1 });
    s.startRestore(["x"]);
    s.add({ id: "a", name: "a" });
    assert.deepStrictEqual(s.clear().map((i) => i.id), ["a"]);
    assert.strictEqual(s.restoring.size, 0);
});
