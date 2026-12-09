/**
 * The state of the widget: which files are selected, which of them are
 * saved into the field value, how many more can be added. Contains no DOM
 * or network code.
 */
(function (root) {
    "use strict";

    const ns = (root.fuw = root.fuw || {});

    const TYPE = { file: "file", url: "url", media: "media" };

    class Selection {
        /**
         * @param {Object} opts
         * @param {Number} opts.maxFiles - 0/falsy means unlimited
         */
        constructor({ maxFiles = 0 } = {}) {
            this.maxFiles = Number(maxFiles) || Infinity;
            /**
             * A field for a single file: a new file replaces the current one
             * instead of hitting the limit.
             */
            this.single = this.maxFiles === 1;
            /** @type {Object[]} - selected files, in the display order */
            this.items = [];
            /**
             * IDs from the initial field value that are not resolved into
             * items yet. They must survive until the resolution is done.
             */
            this.restoring = new Set();
        }

        // ---- limits ----------------------------------------------------

        count() {
            return this.items.length;
        }

        /** Number of files that can still be added to the field. */
        slotsLeft() {
            if (this.single) {
                // the current file can be replaced, unless it's being uploaded
                return this.items.some((item) => item.uploading) ? 0 : 1;
            }

            return Math.max(
                this.maxFiles - this.items.length - this.restoring.size,
                0
            );
        }

        // ---- items -----------------------------------------------------

        find(id) {
            return this.items.find((item) => item.id === String(id)) || null;
        }

        /**
         * @param {Object} item - {id, name, size, type, uploaded, contentType,
         *   signature, file, previewUrl}
         * @returns {Boolean}
         */
        isDuplicate(item) {
            const id = String(item.id);

            return (
                this.restoring.has(id) ||
                this.items.some((existing) => {
                    if (existing.id === id) {
                        return true;
                    }

                    if (item.type === TYPE.url) {
                        return (
                            existing.type === TYPE.url &&
                            existing.name === item.name
                        );
                    }

                    return (
                        !!item.signature && existing.signature === item.signature
                    );
                })
            );
        }

        /**
         * @param {Object} item
         * @returns {Object|null} - the stored item, null if it is a duplicate
         */
        add(item) {
            item = {
                type: TYPE.file,
                uploaded: false,
                uploading: false,
                signature: null,
                file: null,
                previewUrl: null,
                ...item,
                id: String(item.id),
            };

            if (this.isDuplicate(item)) {
                return null;
            }

            this.items.push(item);

            return item;
        }

        /**
         * Remove an item. Items that are being uploaded cannot be removed.
         *
         * @returns {Object|null} - the removed item
         */
        remove(id) {
            const item = this.find(id);

            if (!item || item.uploading) {
                return null;
            }

            this.items.splice(this.items.indexOf(item), 1);

            return item;
        }

        setUploading(id, flag) {
            const item = this.find(id);

            if (item) {
                item.uploading = !!flag;
            }

            return item;
        }

        /**
         * Replace a pseudo ID with the ID of the uploaded file.
         *
         * @returns {Object|null}
         */
        markUploaded(pseudoId, result) {
            const item = this.find(pseudoId);

            if (!item) {
                return null;
            }

            Object.assign(item, {
                id: String(result.id),
                size: result.size,
                uploaded: true,
                uploading: false,
                file: null,
                previewUrl: null,
            });

            return item;
        }

        /**
         * Remove everything that is selected, including the IDs that are
         * still being restored. Items that are being uploaded stay.
         *
         * @returns {Object[]} - removed items
         */
        clear() {
            const removed = this.items.filter((item) => !item.uploading);

            this.items = this.items.filter((item) => !removed.includes(item));
            this.restoring.clear();

            return removed;
        }

        /** Items that are not saved into the field value */
        unsaved() {
            return this.items.filter((item) => !item.uploaded);
        }

        /**
         * Remove all the unsaved items that are not being uploaded
         *
         * @returns {Object[]} - removed items
         */
        discardUnsaved() {
            const removed = this.unsaved().filter((item) => !item.uploading);

            this.items = this.items.filter((item) => !removed.includes(item));

            return removed;
        }

        // ---- field value -----------------------------------------------

        /**
         * IDs for the field value: saved files in the display order, followed
         * by the ones we haven't managed to resolve yet.
         *
         * @returns {String[]}
         */
        ids() {
            const ids = this.items
                .filter((item) => item.uploaded)
                .map((item) => item.id);

            this.restoring.forEach((id) => {
                if (!ids.includes(id)) {
                    ids.push(id);
                }
            });

            return ids;
        }

        startRestore(ids) {
            ids.forEach((id) => this.restoring.add(String(id)));
        }

        finishRestore(id) {
            this.restoring.delete(String(id));
        }

        // ---- statics ---------------------------------------------------

        /**
         * Split the field value into the list of unique IDs
         *
         * @param {String} value
         * @returns {String[]}
         */
        static parseIds(value) {
            const ids = String(value || "")
                .split(",")
                .map((id) => id.trim())
                .filter((id) => id);

            return [...new Set(ids)];
        }

        /**
         * Check the file against the syntax of the `accept` attribute.
         * The browser dialog checks it, but drag and drop doesn't.
         *
         * @param {{name: String, type: String}} file
         * @param {String} accept
         * @returns {Boolean}
         */
        static isAccepted(file, accept) {
            const rules = String(accept || "")
                .split(",")
                .map((rule) => rule.trim().toLowerCase())
                .filter((rule) => rule && rule !== "*" && rule !== "*/*");

            if (!rules.length) {
                return true;
            }

            const name = (file.name || "").toLowerCase();
            const type = (file.type || "").toLowerCase();

            return rules.some((rule) => {
                if (rule.startsWith(".")) {
                    return name.endsWith(rule);
                }

                if (rule.endsWith("/*")) {
                    return type.startsWith(rule.slice(0, -1));
                }

                return type === rule;
            });
        }
    }

    ns.TYPE = TYPE;
    ns.Selection = Selection;

    if (typeof module !== "undefined" && module.exports) {
        module.exports = { Selection, TYPE };
    }
})(typeof window !== "undefined" ? window : globalThis);
