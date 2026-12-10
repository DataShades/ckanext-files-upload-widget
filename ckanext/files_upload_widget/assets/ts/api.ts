/**
 * Calls of the CKAN API used by the widget (everything except the actual
 * upload, which is done by the ckanext-files adapters).
 */
import type { ApiClient, FileDetails } from "./types";

export interface ApiError {
    message: string | null;
    notFound: boolean;
}

export class Api {
    client: ApiClient;
    downloadPath: string;

    /** @param opts.downloadPath - e.g. /file/download */
    constructor(client: ApiClient, { downloadPath }: { downloadPath: string }) {
        this.client = client;
        this.downloadPath = downloadPath;
    }

    downloadUrl(id: string): string {
        return `${this.downloadPath}/${encodeURIComponent(id)}`;
    }

    /** @returns `result` of the API response. Rejects with an {@link ApiError}. */
    _get<T>(action: string, query: string): Promise<T> {
        return this._call("GET", action, query);
    }

    _call<T>(method: "GET" | "POST", action: string, query: string | object): Promise<T> {
        return new Promise((resolve, reject) => {
            this.client.call(
                method,
                action,
                query,
                (data) => resolve(data.result),
                (resp) => {
                    const error = resp?.responseJSON?.error || {};

                    reject({
                        message: error.message || null,
                        notFound: error.message === "Not found: file",
                    } satisfies ApiError);
                },
            );
        });
    }

    /** Remove a file, e.g. an incomplete upload that was canceled. */
    deleteFile(id: string): Promise<unknown> {
        return this._call("POST", "files_file_delete", { id });
    }

    showFile(id: string): Promise<FileDetails> {
        return this._get("files_file_show", `?id=${encodeURIComponent(id)}`);
    }

    /**
     * Files of the current user, one page at a time.
     *
     * @param opts.q - part of the file name
     * @param opts.start - number of files to skip
     * @param opts.rows - page size
     * @returns `count` is the total number of the matching files
     */
    scanFiles({ q = "", start = 0, rows = 30 }: { q?: string; start?: number; rows?: number } = {}): Promise<{
        count: number;
        results: FileDetails[];
    }> {
        const params = new URLSearchParams({ start: String(start), rows: String(rows) });

        if (q) {
            params.set("q", q);
        }

        return this._get("files_file_scan", `?${params}`);
    }
}
