// The queue, one upload attempt and the hardened adapters, without the widget.
import assert from "node:assert";
import { afterEach, test, vi } from "vitest";
import { harden } from "../ckanext/files_upload_widget/assets/ts/adapters";
import { TaskQueue, wait } from "../ckanext/files_upload_widget/assets/ts/queue";
import { transfer, UploadError } from "../ckanext/files_upload_widget/assets/ts/transfer";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A task that ends when the test says so */
function deferred() {
    let resolve, reject;
    const promise = new Promise((ok, fail) => ((resolve = ok), (reject = fail)));

    return { promise, resolve, reject };
}

// ---- queue ----------------------------------------------------------

test("the queue runs at most `limit` tasks, the next one starts when a slot is free", async () => {
    const q = new TaskQueue(2);
    const started = [];
    const tasks = {};

    ["a", "b", "c", "d"].forEach((id) => {
        tasks[id] = deferred();
        q.add(id, () => (started.push(id), tasks[id].promise));
    });

    assert.deepStrictEqual(started, ["a", "b"], "the first two start right away");
    assert.ok(q.isWaiting("c"));

    tasks.b.reject(new Error("a failed task frees its slot too"));
    await tick();
    assert.deepStrictEqual(started, ["a", "b", "c"]);

    tasks.a.resolve();
    await tick();
    assert.deepStrictEqual(started, ["a", "b", "c", "d"]);
});

test("a waiting task can be removed, a task that throws doesn't block the queue", async () => {
    const q = new TaskQueue(1);
    const started = [];
    const first = deferred();

    q.add("a", () => (started.push("a"), first.promise));
    q.add("b", () => started.push("b"));
    q.add("c", () => {
        started.push("c");
        throw new Error("boom");
    });
    q.add("d", () => started.push("d"));

    assert.strictEqual(q.remove("b"), true);
    assert.strictEqual(q.remove("b"), false, "it's gone");

    first.resolve();
    await tick();
    await tick();
    assert.deepStrictEqual(started, ["a", "c", "d"]);
});

test("0 means no limit", () => {
    const q = new TaskQueue(0);
    let started = 0;

    for (let i = 0; i < 10; i++) {
        q.add(String(i), () => (started++, new Promise(() => {})));
    }

    assert.strictEqual(started, 10);
});

test("wait resolves after the delay and rejects as soon as it's aborted", async () => {
    await wait(1);

    const controller = new AbortController();
    const waiting = wait(10_000, controller.signal);
    controller.abort();
    await assert.rejects(waiting, { name: "AbortError" });

    await assert.rejects(wait(1, AbortSignal.abort()), { name: "AbortError" });
});

// ---- transfer -------------------------------------------------------

class Fake extends EventTarget {
    constructor() {
        super();
        this.calls = [];
        this.aborted = false;
    }
    upload(file) {
        this.calls.push(["upload", file]);
        return this.result;
    }
    resume(file, id) {
        this.calls.push(["resume", file, id]);
    }
    abort() {
        this.aborted = true;
    }
    emit(type, detail = {}) {
        this.dispatchEvent(new CustomEvent(type, { detail }));
    }
}

const file = { name: "a.txt", size: 3 };
const run = (adapter, opts = {}) => transfer(adapter, file, { signal: new AbortController().signal, ...opts });

test("transfer resolves with the uploaded file and reports progress and the multipart ID", async () => {
    const adapter = new Fake();
    const progress = [];
    let uploadId = null;
    const done = run(adapter, { onProgress: (l, t) => progress.push([l, t]), onUploadId: (id) => (uploadId = id) });

    adapter.emit("multipartid", { id: "mp" });
    adapter.emit("progress", { loaded: 1, total: 3 });
    adapter.emit("finish", { result: { id: "f1" } });
    adapter.emit("error", { message: "too late, ignored" });

    assert.deepStrictEqual(await done, { id: "f1" });
    assert.deepStrictEqual(progress, [[1, 3]]);
    assert.strictEqual(uploadId, "mp");
});

test("transfer: `fail` is final, `error` and a rejection without an event can be retried", async () => {
    let adapter = new Fake();
    let done = run(adapter);
    adapter.emit("fail", { reasons: { upload: ["bad"] } });
    await assert.rejects(done, (err) => err instanceof UploadError && !err.retryable && err.reasons.upload[0] === "bad");

    adapter = new Fake();
    done = run(adapter);
    adapter.emit("error", { message: "502 Bad Gateway" });
    await assert.rejects(done, (err) => err.retryable && err.message === "502 Bad Gateway");

    adapter = new Fake();
    adapter.result = Promise.reject(new Error("lost"));
    await assert.rejects(run(adapter), (err) => err.retryable && err.message === "lost");
});

test("transfer resumes a multipart upload when it has its ID", () => {
    const adapter = new Fake();
    run(adapter, { resumeId: "mp" });

    assert.deepStrictEqual(adapter.calls, [["resume", file, "mp"]]);
});

test("transfer: aborting stops the adapter and rejects with an AbortError", async () => {
    const adapter = new Fake();
    const controller = new AbortController();
    const done = transfer(adapter, file, { signal: controller.signal });

    controller.abort();
    adapter.emit("finish", { result: { id: "f1" } });

    await assert.rejects(done, { name: "AbortError" });
    assert.ok(adapter.aborted);
});

// ---- hardened adapters ------------------------------------------------

/** A request that the tests answer. Only what the adapters use. */
class FakeRequest extends EventTarget {
    static sent = [];
    constructor() {
        super();
        this.status = 0;
        this.statusText = "";
        this.responseText = "";
        this.headers = {};
        this.aborted = false;
    }
    open(method, url) {
        Object.assign(this, { method, url });
    }
    setRequestHeader(name, value) {
        this.headers[name] = value;
    }
    send(body) {
        this.body = body;
        FakeRequest.sent.push(this);
    }
    abort() {
        this.aborted = true;
        this.dispatchEvent(new Event("loadend"));
    }
    answer(status, text, statusText = "") {
        Object.assign(this, { status, responseText: text, statusText });
        this.dispatchEvent(new Event("load"));
        this.dispatchEvent(new Event("loadend"));
    }
}

afterEach(() => {
    FakeRequest.sent = [];
    vi.unstubAllGlobals();
});

/** What the ckanext-files adapters look like from the inside */
class Base extends EventTarget {
    constructor(settings) {
        super();
        this.settings = settings;
        this.sandbox = { client: { url: (path) => `http://ckan${path}` } };
        this.csrfToken = "token";
        this.paused = [];
    }
    upload(file) {
        const request = new FakeRequest();
        this._sendRequest(request, file, {});
        return new Promise(() => {}); // like Standard on a non-JSON answer: never settles
    }
    _sendRequest(request) {
        request.send(null);
    }
    pause(file) {
        this.paused.push(file);
    }
    _doUpload() {
        return this.chunk;
    }
}

const events = (adapter) => {
    const seen = [];
    ["fail", "error", "finish"].forEach((type) =>
        adapter.addEventListener(type, (e) => seen.push([type, e.detail])),
    );
    return seen;
};

test("harden: a non-JSON answer ends the upload instead of leaving it hanging", () => {
    const Hard = harden(Base);
    assert.strictEqual(harden(Base), Hard, "a class is hardened once");

    let adapter = new Hard({});
    let seen = events(adapter);
    adapter.upload(file, {});
    FakeRequest.sent[0].answer(502, "<html>Bad Gateway</html>", "Bad Gateway");
    assert.deepStrictEqual(seen, [["error", { file, message: "502 Bad Gateway" }]]);

    adapter = new Hard({});
    seen = events(adapter);
    adapter.upload(file, {});
    FakeRequest.sent[1].answer(413, "<html>Too large</html>");
    assert.deepStrictEqual(seen, [["fail", { file, reasons: { upload: ["The file is too large for the server."] } }]]);

    adapter = new Hard({});
    seen = events(adapter);
    adapter.upload(file, {});
    FakeRequest.sent[2].answer(200, '{"success": true, "result": {}}');
    assert.deepStrictEqual(seen, [], "a JSON answer is left to the adapter");
});

test("harden: abort stops the requests and the parts, nothing is reported afterwards", () => {
    const adapter = new (harden(Base))({});
    const seen = events(adapter);

    adapter.upload(file, {});
    adapter.abort();

    assert.ok(FakeRequest.sent[0].aborted);
    assert.deepStrictEqual(adapter.paused, [file]);

    adapter.dispatchEvent(new CustomEvent("finish", { detail: {} }));
    assert.deepStrictEqual(seen, []);
});

test("harden: a failed part is reported, as `fail` for API errors and `error` otherwise", async () => {
    const Hard = harden(Base);

    let adapter = new Hard({});
    let seen = events(adapter);
    adapter.chunk = Promise.reject({ upload: ["Only the final part can be smaller than 5MiB"] });
    await adapter._doUpload(file, {});
    assert.deepStrictEqual(seen, [["fail", { file: null, reasons: { upload: ["Only the final part can be smaller than 5MiB"] } }]]);

    adapter = new Hard({});
    seen = events(adapter);
    adapter.upload(file, {});
    adapter.chunk = Promise.reject("");
    await adapter._doUpload(file, {});
    assert.deepStrictEqual(seen, [["error", { file, message: "" }]]);
});

test("harden: the multipart API calls reject with the API errors or a message, and can be aborted", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const adapter = new (harden(Base))({ uploadAction: "file_widget_multipart_start", completePayload: { keep: 1 } });

    const started = adapter._initializeUpload(new File(["abc"], "a.txt", { type: "text/plain" }), { extra: "x" });
    const start = FakeRequest.sent[0];
    assert.strictEqual(start.url, "http://ckan/api/action/file_widget_multipart_start");
    assert.strictEqual(start.headers["X-CSRFToken"], "token");
    assert.strictEqual(start.body.get("name"), "a.txt");
    assert.strictEqual(start.body.get("size"), "3");
    assert.strictEqual(start.body.get("content_type"), "text/plain");
    assert.strictEqual(start.body.get("extra"), "x");
    start.answer(200, '{"success": true, "result": {"id": "mp"}}');
    assert.deepStrictEqual(await started, { id: "mp" });

    const refreshed = adapter._showUpload("mp");
    FakeRequest.sent[1].answer(404, '{"success": false, "error": {"message": "Not found: file"}}');
    await assert.rejects(refreshed, (err) => err.message === "Not found: file");

    const completed = adapter._completeUpload({ id: "mp" });
    const complete = FakeRequest.sent[2];
    assert.deepStrictEqual(JSON.parse(complete.body), { keep: 1, id: "mp" });
    complete.answer(502, "<html></html>", "Bad Gateway");
    await assert.rejects(completed, (err) => err === "502 Bad Gateway");

    const lost = adapter._showUpload("mp");
    FakeRequest.sent[3].dispatchEvent(new Event("error"));
    await assert.rejects(lost, (err) => err === "The server cannot be reached.");

    adapter._showUpload("mp");
    adapter.abort();
    assert.ok(FakeRequest.sent[4].aborted);
});

test("harden: a multipart upload that is canceled while it starts is removed once the server answers", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const adapter = new (harden(Base))({ uploadAction: "file_widget_multipart_start" });

    const started = adapter._initializeUpload(new File(["abc"], "a.txt", { type: "text/plain" }), {});
    adapter.abort();

    // the server creates the upload anyway: only its answer tells the ID
    const start = FakeRequest.sent[0];
    assert.ok(!start.aborted, "the start request is not aborted");
    start.answer(200, '{"success": true, "result": {"id": "mp"}}');
    await started;

    const removal = FakeRequest.sent[1];
    assert.strictEqual(removal.url, "http://ckan/api/action/files_file_delete");
    assert.deepStrictEqual(JSON.parse(removal.body), { id: "mp" });
});

test("harden: a multipart upload that is not canceled is kept", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const adapter = new (harden(Base))({ uploadAction: "file_widget_multipart_start" });

    const started = adapter._initializeUpload(new File(["abc"], "a.txt", { type: "text/plain" }), {});
    FakeRequest.sent[0].answer(200, '{"success": true, "result": {"id": "mp"}}');
    await started;

    assert.strictEqual(FakeRequest.sent.length, 1);
});
