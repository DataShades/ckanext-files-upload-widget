/**
 * One attempt to upload a file through an adapter, as a promise.
 */
import type { HardAdapter } from "./adapters";
import type { FileDetails, TrackedFile, UploadEvent } from "./types";

export class UploadError extends Error {
    /** The request didn't get through: another attempt may succeed */
    retryable: boolean;
    /** Validation errors of the API */
    reasons: Record<string, unknown>;

    constructor(message: string, retryable: boolean, reasons: Record<string, unknown> = {}) {
        super(message);
        this.name = "UploadError";
        this.retryable = retryable;
        this.reasons = reasons;
    }
}

export const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === "AbortError";

export interface TransferOptions {
    signal: AbortSignal;
    /** Continue this multipart upload instead of starting a new one */
    resumeId?: string | null;
    onProgress?(loaded: number, total: number): void;
    /** A multipart upload has started with this ID */
    onUploadId?(id: string): void;
}

/**
 * Upload the file with a fresh adapter.
 *
 * @returns the created file. Rejects with an {@link UploadError}, or with an
 *   `AbortError` when the signal is aborted.
 */
export function transfer(adapter: HardAdapter, file: TrackedFile, opts: TransferOptions): Promise<FileDetails> {
    return new Promise((resolve, reject) => {
        let ended = false;

        const listeners: Record<string, (e: UploadEvent) => void> = {
            progress: (e) => opts.onProgress?.(e.detail.loaded, e.detail.total),
            multipartid: (e) => e.detail.id && opts.onUploadId?.(e.detail.id),
            finish: (e) => end(() => resolve(e.detail.result)),
            fail: (e) => end(() => reject(new UploadError("rejected", false, e.detail.reasons || {}))),
            error: (e) => end(() => reject(new UploadError(e.detail.message || "", true))),
        };

        const onAbort = () => {
            adapter.abort();
            end(() => reject(new DOMException("The upload is canceled", "AbortError")));
        };

        function end(settle: () => void): void {
            if (ended) {
                return;
            }

            ended = true;
            Object.entries(listeners).forEach(([type, fn]) => adapter.removeEventListener(type, fn as EventListener));
            opts.signal.removeEventListener("abort", onAbort);
            settle();
        }

        if (opts.signal.aborted) {
            return onAbort();
        }

        Object.entries(listeners).forEach(([type, fn]) => adapter.addEventListener(type, fn as EventListener));
        opts.signal.addEventListener("abort", onAbort);

        try {
            const started =
                opts.resumeId && adapter.resume ? adapter.resume(file, opts.resumeId) : adapter.upload(file, {});

            // the adapters report through the events. A rejection that came
            // without one still must not leave the upload hanging.
            Promise.resolve(started).catch((err: unknown) =>
                end(() => reject(new UploadError(err instanceof Error ? err.message : String(err ?? ""), true))),
            );
        } catch (err) {
            end(() => reject(new UploadError(err instanceof Error ? err.message : String(err), true)));
        }
    });
}
