/**
 * Calls of the CKAN API used by the widget (everything except the actual
 * upload, which is done by the ckanext-files adapters).
 */
(function (root) {
    "use strict";

    const ns = (root.fuw = root.fuw || {});

    class Api {
        /**
         * @param {Object} client - `sandbox.client` of CKAN
         * @param {Object} opts
         * @param {String} opts.downloadPath - e.g. /file/download
         */
        constructor(client, { downloadPath }) {
            this.client = client;
            this.downloadPath = downloadPath;
        }

        downloadUrl(id) {
            return `${this.downloadPath}/${encodeURIComponent(id)}`;
        }

        /**
         * @param {String} action
         * @param {String} query
         * @returns {Promise<Object>} - `result` of the API response. Rejects
         *   with {message, notFound}.
         */
        _get(action, query) {
            return new Promise((resolve, reject) => {
                this.client.call(
                    "GET",
                    action,
                    query,
                    (data) => resolve(data.result),
                    (resp) => {
                        const error = (resp && resp.responseJSON && resp.responseJSON.error) || {};

                        reject({
                            message: error.message || null,
                            notFound: error.message === "Not found: file",
                        });
                    }
                );
            });
        }

        /** @returns {Promise<Object>} file details */
        showFile(id) {
            return this._get("files_file_show", `?id=${encodeURIComponent(id)}`);
        }

        /** @returns {Promise<Object[]>} list of file details */
        scanFiles(rows = 1000) {
            // TODO: server-side search and paging instead of fetching everything
            return this._get("files_file_scan", `?rows=${rows}`).then(
                (result) => result.results
            );
        }
    }

    ns.Api = Api;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = { Api };
    }
})(typeof window !== "undefined" ? window : globalThis);
