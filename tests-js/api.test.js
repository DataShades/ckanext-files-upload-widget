const { test } = require("node:test");
const assert = require("node:assert");
const { Api } = require("../ckanext/files_upload_widget/assets/js/fuw-api.js");

const clientReturning = (resp, ok = true) => ({
    calls: [],
    call(method, action, query, onOk, onFail) {
        this.calls.push({ method, action, query });
        ok ? onOk(resp) : onFail(resp);
    },
});

test("showFile and scanFiles unwrap the API response", async () => {
    const client = clientReturning({ result: { id: "1", results: [{ id: "1" }] } });
    const api = new Api(client, { downloadPath: "/file/download" });

    assert.strictEqual((await api.showFile("a b")).id, "1");
    assert.deepStrictEqual(await api.scanFiles(5), [{ id: "1" }]);
    assert.deepStrictEqual(client.calls.map((c) => c.query), ["?id=a%20b", "?rows=5"]);
});

test("errors are classified, tolerating responses without a body", async () => {
    const api = (resp) => new Api(clientReturning(resp, false), { downloadPath: "" });

    await assert.rejects(api({ responseJSON: { error: { message: "Not found: file" } } }).showFile("x"), { notFound: true });
    await assert.rejects(api({ responseJSON: { error: { message: "boom" } } }).showFile("x"), { notFound: false, message: "boom" });
    await assert.rejects(api({}).showFile("x"), { notFound: false, message: null });
    await assert.rejects(api(undefined).scanFiles(), { notFound: false });
});

test("download URL escapes the id", () => {
    assert.strictEqual(new Api({}, { downloadPath: "/files/download" }).downloadUrl("a/b"), "/files/download/a%2Fb");
});
