// The tests load the scripts from the harness, CKAN loads them from webassets.yml.
// They must not drift apart, or the tests would pass while the real page is broken.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { SOURCES } = require("./harness");

const ASSETS = path.resolve(__dirname, "../ckanext/files_upload_widget/assets");

const bundled = () => {
    const yml = fs.readFileSync(path.join(ASSETS, "webassets.yml"), "utf8");
    const jsBlock = yml.slice(yml.indexOf("js:"), yml.indexOf("\ncss:"));

    return [...jsBlock.matchAll(/^\s+- (js\/\S+)$/gm)].map((m) => m[1]);
};

test("webassets.yml loads the scripts in the same order as the tests do", () => {
    const own = bundled().filter((file) => !file.startsWith("js/vendor/"));

    assert.deepStrictEqual(own, SOURCES.map((file) => `js/${path.basename(file)}`));
});

test("every script of the widget is part of the bundle", () => {
    const onDisk = fs.readdirSync(path.join(ASSETS, "js")).filter((f) => f.endsWith(".js"));
    const listed = bundled().map((file) => path.basename(file));

    assert.deepStrictEqual(onDisk.filter((f) => !listed.includes(f)), []);
});

test("vendor libraries are loaded before the widget scripts", () => {
    const files = bundled();
    const firstOwn = files.findIndex((f) => !f.startsWith("js/vendor/"));

    assert.ok(files.slice(firstOwn).every((f) => !f.startsWith("js/vendor/")));
});
