// Templates are pure functions, so XSS can be checked without a DOM.
import assert from "node:assert";
import { test } from "vitest";
import * as utils from "../ckanext/files_upload_widget/assets/ts/utils";
import * as views from "../ckanext/files_upload_widget/assets/ts/views";

const ctx = { t: (s) => s, downloadUrl: (id) => `/dl/${id}` };
const EVIL = `"><img src=x onerror=alert(1)>`;

test("selected item escapes every user controlled value", () => {
    const html = views.selectedItem(
        { id: EVIL, name: EVIL, size: EVIL, type: "file", contentType: EVIL, uploaded: true },
        ctx,
    );

    assert.ok(!html.includes("<img"));
    assert.ok(html.includes("&lt;img"));
});

test("selected item: local previews use the object URL, saved ones the download URL", () => {
    const local = views.selectedItem(
        { id: "p", name: "a.png", size: 1, type: "file", contentType: "image/png", previewUrl: "blob:1" },
        ctx,
    );
    const saved = views.selectedItem(
        { id: "r", name: "a.png", size: 1, type: "file", contentType: "image/png", uploaded: true },
        ctx,
    );
    const other = views.selectedItem({ id: "o", name: "a.zip", size: 1, type: "file", contentType: "application/zip" }, ctx);

    assert.ok(local.includes('data="blob:1"'));
    assert.ok(saved.includes('data="/dl/r"'));
    assert.ok(other.includes("fa-file-archive") && !other.includes("<object"));
    // only unsaved files can be uploaded
    assert.ok(local.includes("file-tile--file-upload") && !saved.includes("file-tile--file-upload"));
});

test("media item escapes values and builds a safe download URL", () => {
    const html = views.mediaItem({ id: "a/b", name: EVIL, size: 2048, content_type: "image/png" }, "inst", ctx);

    assert.ok(!html.includes("<img"));
    assert.ok(html.includes("2 KB"));
    assert.ok(html.includes('id="file-item-inst-a/b"'));
});

test("highlight escapes the name and cannot match inside an entity", () => {
    assert.strictEqual(views.highlightedName("a&b.txt", ""), "a&amp;b.txt");
    assert.strictEqual(views.highlightedName("amp&co", "amp"), "<span class='highlight'>amp</span>&amp;co");
    assert.strictEqual(views.highlightedName("a(b)", "("), "a<span class='highlight'>(</span>b)");
    assert.ok(!views.highlightedName(EVIL, "img").includes("<img"));
});

test("utils: sizes, names, icons survive missing data", () => {
    assert.strictEqual(utils.formatFileSize(undefined), "0 B");
    assert.strictEqual(utils.formatFileSize("2048"), "2 KB");
    assert.match(utils.formatFileSize(1e30), / YB$/);
    assert.strictEqual(utils.truncateFileName("a".repeat(50)).length, 35);
    assert.strictEqual(utils.truncateFileName(null), "");
    assert.strictEqual(utils.iconForContentType(null), "fa fa-file");
    assert.strictEqual(utils.iconForContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), "fa fa-file-excel");
    assert.strictEqual(utils.iconForContentType("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "fa fa-file-word");
    assert.strictEqual(utils.isImageContentType(undefined), false);
    assert.strictEqual(utils.fmt("a %(n)s b %(n)s", { n: 3 }), "a 3 b 3");
    // a value is not expanded again: file names are chosen by users
    assert.strictEqual(
        utils.fmt("%(name)s, %(position)s of %(total)s", { name: "%(total)s.txt", position: 1, total: 2 }),
        "%(total)s.txt, 1 of 2",
    );
    assert.strictEqual(utils.fmt("%(missing)s", {}), "%(missing)s");
    assert.strictEqual(utils.isIncompleteUpload({ storage_data: { multipart: true } }), true);
    assert.strictEqual(utils.isIncompleteUpload({ storage_data: {} }), false);
    assert.strictEqual(utils.isIncompleteUpload({}), false);
    assert.match(utils.generateUUID4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
