/**
 * The upload adapters of ckanext-files, made safe for the widget.
 *
 * The adapters give no way to stop an upload, and several of their failures
 * end without any event, so the upload would wait forever:
 *
 *  - an answer that is not JSON (an HTML 413 or 502 page of the proxy) throws
 *    inside of their `load` handler;
 *  - a failed part of a multipart upload only rejects a promise, which
 *    `Multipart.resume` doesn't even return;
 *  - the API calls of `Multipart` throw when the error response is not JSON.
 *
 * `harden` subclasses an adapter so that it can be aborted and every upload ends
 * with `finish`, `fail`(the API refused it, retrying won't help) or
 * `error`(the request didn't get through, it can be retried). An adapter
 * instance serves one upload: `Multipart` remembers the files it is busy with
 * and doesn't forget the failed ones.
 */
import { _ } from "./i18n";
import type { Adapter, AdapterClass } from "./types";

export interface HardAdapter extends Adapter {
    /** Stop the upload: abort the requests in flight, start no new ones. No event follows. */
    abort(): void;
}

type Reasons = Record<string, unknown>;

/** The parts of the ckanext-files adapters the subclass uses. A fake one may have none of them. */
interface Internals extends Adapter {
    settings: Record<string, any>;
    csrfToken?: string;
    sandbox?: { client: { url(path: string): string } };
    _sendRequest?(request: XMLHttpRequest, ...rest: unknown[]): unknown;
    _doUpload?(file: File, info: unknown): unknown;
}

type InternalsClass = new (settings: Record<string, unknown>) => Internals;

/** Text of an HTTP error, for the people */
function httpMessage(request: XMLHttpRequest): string {
    if (request.status === 413) {
        return _("The file is too large for the server.");
    }

    return request.status ? `${request.status} ${request.statusText}`.trim() : _("The server cannot be reached.");
}

function parseJson(text: string): { ok: true; value: any } | { ok: false } {
    try {
        return { ok: true, value: JSON.parse(text) };
    } catch {
        return { ok: false };
    }
}

const hardened = new WeakMap<AdapterClass, AdapterClass<HardAdapter>>();

export function harden(Base: AdapterClass): AdapterClass<HardAdapter> {
    const known = hardened.get(Base);

    if (known) {
        return known;
    }

    class Hard extends (Base as unknown as InternalsClass) implements HardAdapter {
        _file: File | null = null;
        _aborted = false;
        _requests = new Set<XMLHttpRequest>();

        override upload(file: File, params: object): unknown {
            this._file = file;

            return super.upload(file, params);
        }

        override resume(file: File, id: string): unknown {
            this._file = file;

            return super.resume!(file, id);
        }

        abort(): void {
            this._aborted = true;
            this._requests.forEach((request) => request.abort());

            if (this._file && this.pause) {
                this.pause(this._file);
            }
        }

        override dispatchEvent(event: Event): boolean {
            return this._aborted ? false : super.dispatchEvent(event);
        }

        _error(message: string): void {
            this._emit("error", { message });
        }

        _fail(reasons: Reasons): void {
            this._emit("fail", { reasons });
        }

        _emit(type: string, detail: object): void {
            this.dispatchEvent(new CustomEvent(type, { detail: { file: this._file, ...detail } }));
        }

        /**
         * Remember the request so it can be aborted, and end the upload if
         * the answer is not JSON: the adapter would wait for it forever.
         */
        _track(request: XMLHttpRequest): void {
            this._requests.add(request);
            request.addEventListener("loadend", () => this._requests.delete(request));
            request.addEventListener("load", () => {
                if (parseJson(request.responseText).ok) {
                    return;
                }

                if (request.status >= 400 && request.status < 500) {
                    this._fail({ upload: [httpMessage(request)] });
                } else {
                    this._error(httpMessage(request));
                }
            });
        }

        // Standard: the upload; Multipart: a part of the file. Both pass the request first.
        override _sendRequest(request: XMLHttpRequest, ...rest: unknown[]): unknown {
            this._track(request);

            return super._sendRequest!(request, ...rest);
        }

        // ---- Multipart ---------------------------------------------

        /** Report a failed part, `upload` and `resume` don't. */
        override _doUpload(file: File, info: unknown): Promise<unknown> {
            return Promise.resolve()
                .then(() => super._doUpload!(file, info))
                .catch((err: unknown) => {
                    if (err && typeof err === "object" && !(err instanceof Error)) {
                        this._fail(err as Reasons);
                    } else {
                        this._error(err instanceof Error ? err.message : String(err ?? ""));
                    }
                });
        }

        _initializeUpload(file: File, params: Record<string, string | Blob>): Promise<unknown> {
            const data = new FormData();

            data.append("name", file.name);
            data.append("size", String(file.size));
            data.append("content_type", file.type || "application/octet-stream");
            data.append("sample", file.slice(0, 2048));
            Object.entries(params).forEach(([key, value]) => data.append(key, value));

            // Not aborted with the rest: the server may create the upload anyway,
            // and only the answer tells its ID. If the upload was canceled in the
            // meantime, nobody will ever use it: remove it.
            return this._call(this.settings.uploadAction, data, { detached: true }).then((info) => {
                const id = (info as { id?: string } | null)?.id;

                if (this._aborted && id) {
                    this._call("files_file_delete", { id }).catch(() => {});
                }

                return info;
            });
        }

        _showUpload(id: string): Promise<unknown> {
            return this._call("files_multipart_refresh", { id });
        }

        _completeUpload(info: { id: string }): Promise<unknown> {
            return this._call("files_multipart_complete", { ...this.settings.completePayload, id: info.id });
        }

        /**
         * Call an API action. Resolves with the result. Rejects with the
         * validation errors(an object) when the API refused the call, with a
         * message(a string) when it didn't answer. This is what the adapter
         * expects: it reports the first as `fail`, the second as `error`.
         *
         * @param opts.detached - `abort` doesn't stop the request
         */
        _call(action: string, payload: FormData | object, { detached = false } = {}): Promise<unknown> {
            return new Promise((resolve, reject) => {
                const request = new XMLHttpRequest();

                if (!detached) {
                    this._requests.add(request);
                    request.addEventListener("loadend", () => this._requests.delete(request));
                }
                request.addEventListener("error", () => reject(httpMessage(request)));
                request.addEventListener("load", () => {
                    const answer = parseJson(request.responseText);

                    if (!answer.ok || !answer.value || typeof answer.value !== "object") {
                        reject(httpMessage(request));
                    } else if (answer.value.success) {
                        resolve(answer.value.result);
                    } else {
                        reject(answer.value.error || { upload: [httpMessage(request)] });
                    }
                });

                request.open("POST", this.sandbox!.client.url(`/api/action/${action}`));

                if (this.csrfToken) {
                    request.setRequestHeader("X-CSRFToken", this.csrfToken);
                }

                if (payload instanceof FormData) {
                    request.send(payload);
                } else {
                    request.setRequestHeader("Content-Type", "application/json");
                    request.send(JSON.stringify(payload));
                }
            });
        }
    }

    const result = Hard as unknown as AdapterClass<HardAdapter>;

    hardened.set(Base, result);

    return result;
}
