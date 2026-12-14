;(function() {
	// ckanext/files_upload_widget/assets/ts/api.ts
	var Api = class {
		/** @param opts.downloadPath - e.g. /file/download */
		constructor(client, { downloadPath }) {
			this.client = client;
			this.downloadPath = downloadPath;
		}
		downloadUrl(id) {
			return `${this.downloadPath}/${encodeURIComponent(id)}`;
		}
		/** @returns `result` of the API response. Rejects with an {@link ApiError}. */
		_get(action, query) {
			return this._call("GET", action, query);
		}
		_call(method, action, query) {
			return new Promise((resolve, reject) => {
				this.client.call(method, action, query, (data) => resolve(data.result), (resp) => {
					const error = resp?.responseJSON?.error || {};
					reject({
						message: error.message || null,
						notFound: error.message === "Not found: file"
					});
				});
			});
		}
		/** Remove a file, e.g. an incomplete upload that was canceled. */
		deleteFile(id) {
			return this._call("POST", "files_file_delete", { id });
		}
		showFile(id) {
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
		scanFiles({ q = "", start = 0, rows = 30 } = {}) {
			const params = new URLSearchParams({
				start: String(start),
				rows: String(rows)
			});
			if (q) params.set("q", q);
			return this._get("files_file_scan", `?${params}`);
		}
	};
	// ckanext/files_upload_widget/assets/ts/dom.ts
	/**
	* Showing and hiding elements. jQuery's `.hide()` sets `display: none`, the
	* widget toggles the `hidden` class instead, which its styles (and the focus
	* logic) rely on.
	*/
	function hide($el) {
		$el.each((_i, el) => el.classList.add("hidden"));
		return $el;
	}
	function show$1($el) {
		$el.each((_i, el) => el.classList.remove("hidden"));
		return $el;
	}
	function toggle($el, flag) {
		return flag ? show$1($el) : hide($el);
	}
	function isShown($el) {
		return !$el.hasClass("hidden");
	}
	// ckanext/files_upload_widget/assets/ts/utils.ts
	/**
	* Pure helpers of the file upload widget. They know nothing about the DOM
	* or CKAN, so they can be tested in isolation.
	*/
	/**
	* Generate UUID v4
	* @see https://stackoverflow.com/a/2117523
	*
	* We are generating UUID inside JS just to track the files that are uploaded
	* and to manipulate such files before we will have a real file id.
	*/
	function generateUUID4() {
		return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
	}
	/**
	* Escape a value so it can be safely interpolated into HTML text or into
	* a double-quoted attribute. File names are user controlled.
	*/
	function escapeHtml(value) {
		return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
	}
	/** Escape a value so it can be used as a literal part of a RegExp. */
	function escapeRegExp(value) {
		return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	}
	/**
	* Substitute %(name)s placeholders of an (already translated) string. One
	* pass: a value that contains a placeholder (a file name) is not expanded.
	*/
	function fmt(text, params = {}) {
		return text.replace(/%\((\w+)\)s/g, (match, key) => Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match);
	}
	/** An upload of a big file that was started but never completed: not a usable file. */
	function isIncompleteUpload(file) {
		return !!file.storage_data?.multipart;
	}
	/** Format file size in human readable format */
	function formatFileSize(bytes) {
		const value = Number(bytes);
		if (!value || value < 0) return "0 B";
		const k = 1024;
		const sizes = [
			"B",
			"KB",
			"MB",
			"GB",
			"TB",
			"PB",
			"EB",
			"ZB",
			"YB"
		];
		const i = Math.min(Math.floor(Math.log(value) / Math.log(k)), sizes.length - 1);
		return parseFloat((value / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
	}
	/** Truncate file name if it is longer than the maximum length */
	function truncateFileName(fileName, maxLength = 35) {
		const name = String(fileName ?? "");
		if (name.length <= maxLength) return name;
		const keepLength = Math.floor((maxLength - 3) / 2);
		return `${name.substring(0, keepLength)}...${name.substring(name.length - keepLength)}`;
	}
	function isImageContentType(contentType) {
		return (contentType || "").startsWith("image");
	}
	var ICONS = [
		["image", "fa-file-image"],
		["audio", "fa-file-audio"],
		["video", "fa-file-video"],
		["text", "fa-file-alt"],
		["application/pdf", "fa-file-pdf"],
		["application/vnd.ms-excel", "fa-file-excel"],
		["application/vnd.openxmlformats-officedocument.spreadsheetml", "fa-file-excel"],
		["application/zip", "fa-file-archive"],
		["application/gzip", "fa-file-archive"],
		["application/x-tar", "fa-file-archive"],
		["application/vnd.ms-powerpoint", "fa-file-powerpoint"],
		["application/vnd.openxmlformats-officedocument.presentationml", "fa-file-powerpoint"],
		["application/msword", "fa-file-word"],
		["application/vnd.openxmlformats-officedocument", "fa-file-word"]
	];
	/** Font awesome icon classes based on a file content type */
	function iconForContentType(contentType) {
		const type = contentType || "";
		const match = ICONS.find(([prefix]) => type.startsWith(prefix));
		return `fa ${match ? match[1] : "fa-file"}`;
	}
	/** @returns the URL, if the pasted text is a single http(s) URL */
	function parseUrl(text) {
		const value = (text || "").trim();
		if (!value || /\s/.test(value)) return null;
		try {
			const url = new URL(value);
			return url.protocol === "http:" || url.protocol === "https:" ? value : null;
		} catch {
			return null;
		}
	}
	/**
	* Clipboard images are all called `image.png`. Give them a unique name.
	*
	* @param index - position among the pasted files
	*/
	function pastedFileName(contentType, index, now) {
		const ext = ((contentType || "").split("/")[1] || "png").split(/[+;]/)[0].replace(/[^a-z0-9]/gi, "") || "png";
		return `pasted-${(now || /* @__PURE__ */ new Date()).toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-")}${index ? `-${index + 1}` : ""}.${ext}`;
	}
	/** Turn an error value of the API (string, list, nested object) into text. */
	function formatReason(value) {
		if (Array.isArray(value)) return value.map(formatReason).join(", ");
		if (value && typeof value === "object") return Object.entries(value).map(([k, v]) => `${k}: ${formatReason(v)}`).join("; ");
		return String(value);
	}
	// ckanext/files_upload_widget/assets/ts/i18n.ts
	var translate = fmt;
	var _ = (text, params) => translate(text, params);
	function setTranslate(fn) {
		translate = fn;
	}
	// ckanext/files_upload_widget/assets/ts/notify.ts
	/**
	* Toasts of the widget. Every message goes through here, so this is the only
	* place that knows how a toast is shown:
	*
	* - CKAN >= 2.12 has `ckan.toast` (Bootstrap 5, dark theme, aria-live);
	* - CKAN 2.11 doesn't, so a small Bootstrap 5 toast is built here.
	*
	* `title` and `message` are PLAIN TEXT. `ckan.toast` puts them into the markup
	* as HTML, and the text contains file names, which are chosen by users: they
	* are escaped for it here, so callers never have to think about it. The
	* fallback uses `textContent`, which cannot inject anything.
	*/
	var TYPES = {
		error: "danger",
		success: "success",
		warning: "warning"
	};
	var options = {
		/** How long a toast stays on the screen, ms. */
		delay: 7e3,
		position: "bottom-right"
	};
	/** Is the toast of CKAN used, or the fallback. */
	var usesCkanToast = () => typeof window.ckan?.toast === "function";
	function viaCkanToast(level, title, message) {
		window.ckan.toast({
			type: TYPES[level],
			title: escapeHtml(title),
			message: escapeHtml(message),
			delay: options.delay,
			position: options.position
		});
	}
	var CONTAINER_ID = "fuw-toasts";
	function container() {
		let el = document.getElementById(CONTAINER_ID);
		if (!el) {
			el = document.createElement("div");
			el.id = CONTAINER_ID;
			el.className = "toast-container position-fixed bottom-0 end-0 p-3";
			el.setAttribute("aria-live", "polite");
			el.setAttribute("aria-atomic", "true");
			document.body.appendChild(el);
		}
		return el;
	}
	/** Bootstrap 5 markup, built with DOM calls and `textContent` only. */
	function viaFallback(level, title, message) {
		const type = TYPES[level];
		const toast = document.createElement("div");
		toast.className = `toast show align-items-center border-0 text-bg-${type}`;
		toast.setAttribute("role", level === "error" ? "alert" : "status");
		const row = document.createElement("div");
		row.className = "d-flex";
		const body = document.createElement("div");
		body.className = "toast-body";
		if (title) {
			const heading = document.createElement("strong");
			heading.className = "d-block";
			heading.textContent = title;
			body.appendChild(heading);
		}
		body.appendChild(document.createTextNode(message));
		const close = document.createElement("button");
		close.type = "button";
		close.className = `btn-close me-2 m-auto${type === "warning" ? "" : " btn-close-white"}`;
		close.setAttribute("aria-label", "Close");
		const remove = () => toast.remove();
		close.addEventListener("click", remove);
		window.setTimeout(remove, options.delay);
		row.append(body, close);
		toast.appendChild(row);
		container().appendChild(toast);
	}
	/**
	* The live region of the widget. An open modal makes the rest of the page
	* inert for screen readers, so a toast, which lives in the `body`, is not
	* announced while the modal is open. The widget has a visually hidden
	* `role="status"` element inside of the modal and registers it here.
	* When the modal is closed the region is hidden and the toast is the
	* feedback, so nothing is announced twice.
	*/
	var liveRegion = null;
	function bindRegion(el) {
		liveRegion = el || null;
	}
	/**
	* Put the text into a live region.
	*
	* @param text - plain text
	* @param region - defaults to the registered one
	*/
	function announce(text, region) {
		const target = region || liveRegion;
		const value = text === void 0 || text === null ? "" : String(text);
		if (!target || !value) return;
		target.textContent = target.textContent === value ? `${value} ` : value;
	}
	function show(level, { title, message } = {}) {
		let titleText = title === void 0 || title === null ? "" : String(title);
		let messageText = message === void 0 || message === null ? "" : String(message);
		if (!messageText) [messageText, titleText] = [titleText, ""];
		if (!messageText) return;
		announce(titleText ? `${titleText}: ${messageText}` : messageText);
		(usesCkanToast() ? viaCkanToast : viaFallback)(level, titleText, messageText);
	}
	var error = (opts) => show("error", opts);
	var success = (opts) => show("success", opts);
	var warning = (opts) => show("warning", opts);
	// ckanext/files_upload_widget/assets/ts/types.ts
	/**
	* Types shared by the modules of the widget, and the globals of CKAN and
	* ckanext-files the widget relies on. CKAN ships no typings, so only the
	* parts that are used here are described.
	*/
	var TYPE = {
		file: "file",
		url: "url",
		media: "media"
	};
	// ckanext/files_upload_widget/assets/ts/views.ts
	/** Element of the list of selected files */
	function selectedItem(item, ctx) {
		const contentType = item.contentType || "text/plain";
		const preview = isImageContentType(contentType) ? item.uploaded ? ctx.downloadUrl(item.id) : item.previewUrl || "" : "";
		const uploadTitle = ctx.t("Upload");
		const removeTitle = ctx.t("Remove");
		const uploadLabel = ctx.t("Upload %(name)s", { name: item.name });
		const removeLabel = ctx.t("Remove %(name)s", { name: item.name });
		const cancelTitle = ctx.t("Cancel the upload");
		const cancelLabel = ctx.t("Cancel the upload of %(name)s", { name: item.name });
		const moveTitle = ctx.t("Drag or use the arrow keys to change the order");
		const moveLabel = ctx.t("Move %(name)s", { name: item.name });
		return `<li
        class="fuw-selected-files--file-item-wrapper fuw-selected-file"
        fuw-file-name="${escapeHtml(item.name)}"
        fuw-file-id="${escapeHtml(item.id)}"
        fuw-file-size="${escapeHtml(item.size)}"
        fuw-file-type="${escapeHtml(item.type)}"
        fuw-file-uploaded="${!!item.uploaded}"
        fuw-file-uploading="${!!item.uploading}"
        >
        <button type="button" class="fuw-selected-files--handle" title="${escapeHtml(moveTitle)}" aria-label="${escapeHtml(moveLabel)}"><i class="fa-solid fa-grip-vertical" aria-hidden="true"></i></button>
        <div class="fuw-selected-files--file-preview">
            <div class="file-tile--file-icon">
                ${preview ? `<object data="${escapeHtml(preview)}" type="${escapeHtml(contentType)}"></object>` : `<i class="${iconForContentType(contentType)}"></i>`}
            </div>
        </div>
        <div class="fuw-selected-files--file-info">
            <div class="fuw-selected-files--file-name" title="${escapeHtml(item.name)}">${escapeHtml(truncateFileName(item.name))}</div>
            <div class="fuw-selected-files--file-size">${formatFileSize(item.size)}</div>
            <div class="fuw-selected-files--file-status"></div>
        </div>
        <div class="fuw-selected-files--file-control">
            ${!item.uploaded ? `<button type="button" class="file-tile--file-upload" title="${escapeHtml(uploadTitle)}" aria-label="${escapeHtml(uploadLabel)}"><i class="fa-solid fa-upload" aria-hidden="true"></i></button>
            <button type="button" class="file-tile--file-cancel hidden" title="${escapeHtml(cancelTitle)}" aria-label="${escapeHtml(cancelLabel)}"><i class="fa-solid fa-ban" aria-hidden="true"></i></button>` : ""}
            <button type="button" class="file-tile--file-remove" title="${escapeHtml(removeTitle)}" aria-label="${escapeHtml(removeLabel)}"><i class="fa-solid fa-times" aria-hidden="true"></i></button>
        </div>
        <div class="fuw-selected-files--progress"></div>
    </li>
    `;
	}
	/**
	* Progress of an upload: a native `<progress>`, filled by the upload events.
	* It has no value(an indeterminate bar) while the upload waits for its turn,
	* and is removed when the upload ends.
	*/
	function progress(item, ctx) {
		return `<progress max="1" aria-label="${escapeHtml(ctx.t("Upload progress of %(name)s", { name: item.name }))}"></progress>`;
	}
	/**
	* Element of the media gallery
	*
	* @param instanceId - used to make checkbox IDs unique
	*/
	function mediaItem(file, instanceId, ctx) {
		const contentType = file.content_type || "";
		const inputId = escapeHtml(`file-item-${instanceId}-${file.id}`);
		return `
        <li
            class="files--file-item"
            fuw-file-name="${escapeHtml(file.name)}"
            fuw-file-id="${escapeHtml(file.id)}"
            fuw-file-size="${escapeHtml(file.size)}"
            fuw-file-type="media"
            fuw-file-content-type="${escapeHtml(contentType)}">
            <input type="checkbox" name="${inputId}" id="${inputId}">
            <label for="${inputId}">
                ${isImageContentType(contentType) ? `<object data="${escapeHtml(ctx.downloadUrl(file.id))}" type="${escapeHtml(contentType)}"></object>` : `<i class="${iconForContentType(contentType)}"></i>`}
                <span class="file-name">${escapeHtml(truncateFileName(file.name))}</span>
                <span class="file-size text-muted">(${formatFileSize(file.size)})</span>
            </label>
        </li>
    `;
	}
	/**
	* File name with the matches of the search query wrapped into a
	* `<span class="highlight">`. The match cannot hit an HTML entity, because
	* the raw name is split first and only then every part is escaped.
	*/
	function highlightedName(name, query) {
		const shown = truncateFileName(name);
		if (!query) return escapeHtml(shown);
		return shown.split(new RegExp(`(${escapeRegExp(query)})`, "gi")).map((part, idx) => idx % 2 ? `<span class='highlight'>${escapeHtml(part)}</span>` : escapeHtml(part)).join("");
	}
	// ckanext/files_upload_widget/assets/ts/part-gallery.ts
	var GalleryPart = class {
		/**
		* Load the first page of the gallery if we haven't done it yet or
		* if it's outdated.
		*/
		_ensureGalleryLoaded() {
			if (this.options.disableMedia || !this.galleryStale) return;
			this.galleryStale = false;
			this._loadGallery(false);
		}
		/**
		* Request a page of files matching the current query. A response
		* that is not the latest one is dropped, so a slow answer to an
		* old query cannot overwrite the newer results.
		*
		* @param append - add the next page to the list instead of replacing it
		*   with the first one
		*/
		_loadGallery(append) {
			const token = ++this.galleryRequest;
			const query = this.galleryQuery;
			this.mediaMoreBtn.prop("disabled", true);
			this.api.scanFiles({
				q: query,
				start: append ? this.galleryLoaded : 0,
				rows: this.options.galleryPageSize
			}).then((result) => {
				if (token === this.galleryRequest) this._renderGallery(result, append, query);
			}, (error$3) => {
				if (token !== this.galleryRequest) return;
				this.galleryStale = true;
				this.mediaMoreBtn.prop("disabled", false);
				error({ message: error$3.message || _("Cannot load the list of files.") });
			});
		}
		_renderGallery(result, append, query) {
			const files = result.results;
			if (!append) {
				this.mediaFilesContainer.empty();
				this.galleryLoaded = 0;
				this._updateMediaSelection();
			}
			files.filter((file) => !isIncompleteUpload(file)).forEach((file) => {
				const item = $(mediaItem(file, this.options.instanceId, this.viewContext));
				if (query) item.find("label span.file-name").html(highlightedName(file.name, query));
				this.mediaFilesContainer.append(item);
			});
			this.galleryLoaded += files.length;
			const isEmpty = this.mediaFilesContainer.children().length === 0;
			toggle(this.mediaFilesContainer, !isEmpty);
			toggle(this.mediaFilesEmptyContainer, isEmpty);
			this.mediaMoreBtn.prop("disabled", false);
			toggle(this.mediaMoreBtn, this.galleryLoaded < result.count);
			this._announceGalleryResults(result.count);
		}
		_onLoadMoreFiles() {
			this._loadGallery(true);
		}
		/** Search on the server, after the user stops typing. */
		_onFileSearch() {
			clearTimeout(this.searchTimer);
			this.searchTimer = setTimeout(() => {
				const query = String(this.fileSearchInput.val()).trim();
				if (query === this.galleryQuery) return;
				this.galleryQuery = query;
				this.galleryStale = false;
				this._loadGallery(false);
			}, this.options.searchDelay);
		}
		_announceGalleryResults(count) {
			this._announce(count ? _("Files found: %(count)s", { count }) : _("No files found"));
		}
		_checkedMediaFiles() {
			return this.el.find(`${this.const.mediaFileItem} input:checked`);
		}
		_countSelectedMediaFiles() {
			return this._checkedMediaFiles().length;
		}
		_onMediaFileCheck(e) {
			if (this.state.single && e.target.checked) this._checkedMediaFiles().not(e.target).prop("checked", false);
			if (this._countSelectedMediaFiles() > this.state.slotsLeft()) {
				e.target.checked = false;
				this._showLimitError();
			}
			this._updateMediaSelection();
		}
		_updateMediaSelection() {
			const selected = this._countSelectedMediaFiles();
			this.mediaSelectBtn.find("span").text(selected);
			toggle(this.mediaWindowFooter, !!selected);
		}
		_onMediaFilesSelected() {
			const selectedFiles = this._checkedMediaFiles();
			if (selectedFiles.length > this.state.slotsLeft()) return this._showLimitError();
			selectedFiles.each((_i, element) => {
				const fileItem = $(element).closest("li");
				const attr = (name) => fileItem.attr(name) || "";
				const item = {
					id: attr(this.const.attrFileId),
					name: attr(this.const.attrFileName),
					size: attr(this.const.attrFileSize),
					type: TYPE.media,
					uploaded: true,
					contentType: attr(this.const.attrContentType)
				};
				this._replaceCurrentFile(item);
				this._addFileItem(item);
			});
			selectedFiles.prop("checked", false);
			this._updateMediaSelection();
			this._disableUrlWindow();
			this._disableMediaWindow();
			this._updateFileIdsInput();
			this._toggleSelectedFilesButton();
			if (this.state.single) this._finishSingle();
			else this._openSelectionWindow();
		}
		_onCancelMediaFileSelect() {
			this._checkedMediaFiles().prop("checked", false);
			this._updateMediaSelection();
		}
	};
	// ckanext/files_upload_widget/assets/ts/part-navigation.ts
	/**
	* Moving between the windows of the modal (upload, URL, gallery, selected files)
	* and the limit on the number of files.
	*
	* Methods of the `file-upload-widget` CKAN module, see widget.ts.
	*/
	var NavigationPart = class {
		/**
		* "Browse files" is a button, which opens the dialog of the hidden
		* file input. A label can't take focus, a button can.
		*/
		_onFileInputTriggered(e) {
			if (this._isFileNumLimitReached(e)) return;
			this.fileInput.val("");
			this.fileInput.get(0)?.click();
		}
		_onUrlInputTriggered(e) {
			if (this._isFileNumLimitReached(e)) return;
			this._returnFocusTo = this.urlInputBtn;
			this._enableUrlWindow();
			hide(this.mainWindow);
			show$1(this.cancelBtn);
			this._focusCurrentWindow();
		}
		_onMediaInputTriggered(e) {
			if (this._isFileNumLimitReached(e)) return;
			this._returnFocusTo = this.mediaInputBtn;
			this._enableMediaWindow();
			this._ensureGalleryLoaded();
			hide(this.mainWindow);
			show$1(this.cancelBtn);
			this._focusCurrentWindow();
		}
		_onCancelAction() {
			this._disableUrlWindow();
			this._disableMediaWindow();
			this._toggleSelectionWindow(false);
			hide(this.cancelBtn);
			show$1(this.mainWindow);
			this._focusCurrentWindow();
		}
		_enableUrlWindow() {
			this.urlWindow.find("input").prop("disabled", false);
			show$1(this.urlWindow);
		}
		_disableUrlWindow() {
			this.urlWindow.find("input").prop("disabled", true);
			hide(this.urlWindow);
		}
		_enableMediaWindow() {
			this.mediaWindow.find("input").prop("disabled", false);
			show$1(this.mediaWindow);
		}
		_disableMediaWindow() {
			this.mediaWindow.find("input").prop("disabled", true);
			hide(this.mediaWindowFooter);
			hide(this.mediaWindow);
		}
		_onCloseSelectedFiles() {
			this._toggleSelectionWindow(false);
			hide(this.cancelBtn);
			hide(this.urlWindow);
			hide(this.mediaWindow);
			show$1(this.mainWindow);
			this._focusCurrentWindow();
		}
		_onOpenSelectedFiles() {
			this._returnFocusTo = this.openSelectedFilesBtn;
			this._toggleSelectionWindow(true);
			this._focusCurrentWindow();
		}
		/**
		* Single file mode: the file is in place, so go back to the main
		* window and close the modal.
		*/
		_finishSingle() {
			this._onCloseSelectedFiles();
			const modal = this.modalEl;
			const el = modal.get(0);
			const instance = el && window.bootstrap?.Modal?.getInstance(el);
			if (instance) instance.hide();
			else if (typeof modal.modal === "function") modal.modal("hide");
		}
		_toggleFileSelectionWindow(flag) {
			this._toggleSelectionWindow(flag);
			if (!flag) {
				show$1(this.mainWindow);
				hide(this.cancelBtn);
			}
		}
		/**
		* Show or hide the list of selected files. It's drawn over the
		* other windows, so while it's open they are made inert: they
		* can't take focus and screen readers skip them.
		*/
		_toggleSelectionWindow(flag) {
			toggle(this.selectionWindow, flag);
			this.baseContent.prop("inert", !!flag);
			this.baseContent.attr("aria-hidden", flag ? "true" : null);
		}
		/**
		* Show the list of selected files and move the focus into it.
		* Going back brings the focus to where the user was.
		*/
		_openSelectionWindow() {
			if (!isShown(this.selectionWindow)) this._returnFocusTo = this._focusedControl();
			this._toggleSelectionWindow(true);
			this._focusCurrentWindow();
		}
		/** The control of the base window that has the focus, if any. */
		_focusedControl() {
			const active = document.activeElement;
			return active && this.baseContent.has(active).length ? $(active) : null;
		}
		/**
		* Focusable elements of the modal that the user can reach. Hidden
		* windows (`.hidden`) and the inert one are skipped.
		*/
		_focusableElements() {
			return this.modalEl.find("a[href], button, input, select, textarea, [tabindex]").filter((_i, el) => {
				const control = el;
				return !control.disabled && control.type !== "hidden" && el.getAttribute("tabindex") !== "-1" && el.style.display !== "none" && !$(el).closest(".hidden, [inert]").length;
			});
		}
		/**
		* Move the focus to the first sensible element of the window that
		* is on the screen. Hiding the window that had the focus drops the
		* focus on the `body`, which is outside of the modal, so every
		* switch ends with a call to this method.
		*/
		_focusCurrentWindow() {
			let target;
			if (isShown(this.selectionWindow)) target = this.closeSelectedFilesBtn;
			else if (isShown(this.urlWindow)) target = this.urlInput;
			else if (isShown(this.mediaWindow)) target = this.fileSearchInput;
			else {
				const reachable = this._focusableElements();
				target = [this._returnFocusTo, this.openSelectedFilesBtn].filter((el) => !!el && el.length > 0 && reachable.is(el)).concat([this.fileInputBtn])[0];
				this._returnFocusTo = null;
			}
			target.get(0)?.focus();
		}
		/** Keep Tab inside of the modal(Bootstrap 5 does it, 3 doesn't). */
		_onModalKeydown(e) {
			if (e.key !== "Tab") return;
			const items = this._focusableElements();
			if (!items.length) return;
			const first = items.get(0);
			const last = items.get(items.length - 1);
			const active = document.activeElement;
			const inside = !!active && items.is(active);
			if (e.shiftKey && (active === first || !inside)) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && (active === last || !inside)) {
				e.preventDefault();
				first.focus();
			}
		}
		_onModalShown() {
			this._focusCurrentWindow();
		}
		/** Say something to screen readers, inside of the modal. */
		_announce(text) {
			announce(text, this.statusEl.get(0));
		}
		_toggleSelectedFilesButton() {
			const selected = this.state.count() + this.state.restoring.size;
			this.openSelectedFilesBtn.find("span").text(selected);
			toggle(this.openSelectedFilesBtn, selected);
			this._announce(_("Selected files: %(count)s", { count: selected }));
		}
		_onUrlKeydown(e) {
			if (e.key === "Enter") {
				e.preventDefault();
				this._onUrlImport(e);
			}
		}
		_onSearchKeydown(e) {
			if (e.key === "Enter") e.preventDefault();
		}
		_showLimitError() {
			error({ message: _("You have reached the maximum number of files (%(limit)s).", { limit: this.state.maxFiles }) });
		}
		/**
		* Block the event and notify the user if no more files can be added.
		*
		* @returns is file number limit reached flag
		*/
		_isFileNumLimitReached(e) {
			if (this.state.slotsLeft() > 0) return false;
			e.preventDefault();
			this._showLimitError();
			return true;
		}
	};
	// ckanext/files_upload_widget/assets/ts/part-reorder.ts
	/**
	* Changing the order of the selected files: dragging an item by its handle
	* or moving it with the arrow keys. The order of the saved files is the
	* order of the IDs in the field value.
	*
	* The drag uses pointer events, not the HTML drag and drop: it works the same
	* for a mouse, a pen and a finger, and doesn't conflict with dropping files
	* into the widget. The item follows the pointer in the DOM, the state is
	* updated once the item is dropped.
	*
	* Methods of the `file-upload-widget` CKAN module, see widget.ts.
	*/
	/** Distance from the edge of the list, that scrolls it during a drag, px */
	var SCROLL_EDGE = 40;
	var SCROLL_STEP = 10;
	var ReorderPart = class {
		_onReorderStart(e) {
			const original = e.originalEvent;
			if ((original?.button ?? 0) !== 0 || this.state.single || this.reorderDrag) return;
			const handle = e.currentTarget;
			const fileEl = $(handle).closest(this.const.selectedFileItem);
			e.preventDefault();
			if (original?.pointerId !== void 0) handle.setPointerCapture?.(original.pointerId);
			this.reorderDrag = {
				el: fileEl,
				nextEl: fileEl.get(0).nextElementSibling
			};
			fileEl.addClass("fuw-dragging");
			const ns = this._reorderNamespace();
			$(document).on(`pointermove${ns}`, (ev) => this._onReorderMove(ev)).on(`pointerup${ns} pointercancel${ns}`, (ev) => this._onReorderEnd(ev));
		}
		/** jQuery event namespace of the document listeners of this widget */
		_reorderNamespace() {
			return `.fuwReorder${this.options.instanceId}`;
		}
		_onReorderMove(e) {
			const drag = this.reorderDrag;
			if (!drag) return;
			const y = e.originalEvent?.clientY ?? 0;
			this._scrollListDuringDrag(y);
			const before = this.selectedFilesContainer.children(this.const.selectedFileItem).not(drag.el).toArray().find((el) => {
				const rect = el.getBoundingClientRect();
				return y < rect.top + rect.height / 2;
			});
			const dragged = drag.el.get(0);
			if (before) {
				if (dragged.nextElementSibling !== before) before.before(dragged);
			} else if (dragged.nextElementSibling) this.selectedFilesContainer.append(dragged);
		}
		_scrollListDuringDrag(y) {
			const list = this.selectedFilesContainer.get(0);
			if (!list) return;
			const rect = list.getBoundingClientRect();
			if (y < rect.top + SCROLL_EDGE) list.scrollTop -= SCROLL_STEP;
			else if (y > rect.bottom - SCROLL_EDGE) list.scrollTop += SCROLL_STEP;
		}
		_onReorderEnd(e) {
			const drag = this.reorderDrag;
			if (!drag) return;
			this.reorderDrag = null;
			drag.el.removeClass("fuw-dragging");
			$(document).off(this._reorderNamespace());
			if (e.type === "pointercancel") {
				if (drag.nextEl && drag.nextEl.parentNode) drag.nextEl.before(drag.el.get(0));
				else this.selectedFilesContainer.append(drag.el);
				return;
			}
			this._commitOrder(drag.el);
		}
		/** Arrow keys move the item by one position, Home/End to the edges. */
		_onReorderKeydown(e) {
			const fileEl = $(e.currentTarget).closest(this.const.selectedFileItem);
			const all = this.selectedFilesContainer.children(this.const.selectedFileItem);
			const idx = all.index(fileEl);
			const target = {
				ArrowUp: idx - 1,
				ArrowDown: idx + 1,
				Home: 0,
				End: all.length - 1
			}[e.key];
			if (target === void 0) return;
			e.preventDefault();
			if (target < 0 || target >= all.length || target === idx) return;
			if (target < idx) all.eq(target).before(fileEl);
			else all.eq(target).after(fileEl);
			e.currentTarget.focus();
			fileEl.get(0).scrollIntoView?.({ block: "nearest" });
			this._commitOrder(fileEl);
		}
		/** Take the order from the list and save it into the state and the field value. */
		_commitOrder(fileEl) {
			const all = this.selectedFilesContainer.children(this.const.selectedFileItem);
			const ids = all.toArray().map((el) => el.getAttribute(this.const.attrFileId) || "");
			if (!this.state.reorder(ids)) return;
			this._updateFileIdsInput();
			this._announce(_("%(name)s, position %(position)s of %(total)s", {
				name: fileEl.attr(this.const.attrFileName) || "",
				position: all.index(fileEl) + 1,
				total: all.length
			}));
		}
	};
	// ckanext/files_upload_widget/assets/ts/state.ts
	/**
	* The state of the widget: which files are selected, which of them are
	* saved into the field value, how many more can be added. Contains no DOM
	* or network code.
	*/
	var Selection = class {
		/** @param opts.maxFiles - 0/falsy means unlimited */
		constructor({ maxFiles = 0 } = {}) {
			this.items = [];
			this.restoring = /* @__PURE__ */ new Set();
			this.restoreOrder = [];
			this.maxFiles = Number(maxFiles) || 1e400;
			this.single = this.maxFiles === 1;
		}
		count() {
			return this.items.length;
		}
		/** Number of files that can still be added to the field. */
		slotsLeft() {
			if (this.single) return this.items.some((item) => item.uploading) ? 0 : 1;
			return Math.max(this.maxFiles - this.items.length - this.restoring.size, 0);
		}
		find(id) {
			return this.items.find((item) => item.id === String(id)) || null;
		}
		isDuplicate(item) {
			const id = String(item.id);
			return this.restoring.has(id) || this.items.some((existing) => {
				if (existing.id === id) return true;
				if (item.type === TYPE.url) return existing.type === TYPE.url && existing.name === item.name;
				return !!item.signature && existing.signature === item.signature;
			});
		}
		/** @returns the stored item, null if it is a duplicate */
		add(item) {
			const stored = {
				type: TYPE.file,
				uploaded: false,
				uploading: false,
				signature: null,
				file: null,
				previewUrl: null,
				uploadId: null,
				...item,
				id: String(item.id)
			};
			if (this.isDuplicate(stored)) return null;
			this.items.splice(this._insertIndex(stored.id), 0, stored);
			return stored;
		}
		/**
		* Where a new item goes: to the end, unless it's from the initial value.
		* Then it goes before the first restored item that followed it there.
		*/
		_insertIndex(id) {
			const position = this.restoreOrder.indexOf(id);
			if (position === -1) return this.items.length;
			return this._restoredPosition(position, this.items.map((item) => item.id));
		}
		/**
		* Index in `ids` before the first ID that follows `position` in the
		* initial value, the end of `ids` if there is none.
		*/
		_restoredPosition(position, ids) {
			const next = ids.findIndex((id) => this.restoreOrder.indexOf(id) > position);
			return next === -1 ? ids.length : next;
		}
		/**
		* Put the items into the given order. IDs that are not selected are
		* ignored, items that are not mentioned keep their order at the end.
		*
		* @returns whether the order has changed
		*/
		reorder(ids) {
			const rank = (item) => {
				const idx = ids.indexOf(item.id);
				return idx === -1 ? ids.length : idx;
			};
			const sorted = [...this.items].sort((a, b) => rank(a) - rank(b));
			const changed = sorted.some((item, idx) => item !== this.items[idx]);
			this.items = sorted;
			return changed;
		}
		/**
		* Remove an item. Items that are being uploaded cannot be removed.
		*
		* @returns the removed item
		*/
		remove(id) {
			const item = this.find(id);
			if (!item || item.uploading) return null;
			this.items.splice(this.items.indexOf(item), 1);
			return item;
		}
		setUploading(id, flag) {
			const item = this.find(id);
			if (item) item.uploading = !!flag;
			return item;
		}
		/** Replace a pseudo ID with the ID of the uploaded file. */
		markUploaded(pseudoId, result) {
			const item = this.find(pseudoId);
			if (!item) return null;
			Object.assign(item, {
				id: String(result.id),
				size: result.size,
				uploaded: true,
				uploading: false,
				file: null,
				previewUrl: null,
				uploadId: null
			});
			return item;
		}
		/**
		* Remove everything that is selected, including the IDs that are
		* still being restored. Items that are being uploaded stay.
		*
		* @returns removed items
		*/
		clear() {
			const removed = this.items.filter((item) => !item.uploading);
			this.items = this.items.filter((item) => !removed.includes(item));
			this.restoring.clear();
			return removed;
		}
		/**
		* Remove everything but the item, including the IDs that are still
		* being restored. Items that are being uploaded stay.
		*
		* @returns removed items
		*/
		keepOnly(id) {
			const removed = this.items.filter((item) => item.id !== String(id) && !item.uploading);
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
		* @returns removed items
		*/
		discardUnsaved() {
			const removed = this.unsaved().filter((item) => !item.uploading);
			this.items = this.items.filter((item) => !removed.includes(item));
			return removed;
		}
		/**
		* IDs for the field value: saved files in the display order. The ones
		* we haven't managed to resolve yet keep their place from the initial
		* value.
		*/
		ids() {
			const ids = this.items.filter((item) => item.uploaded).map((item) => item.id);
			this.restoreOrder.forEach((id, position) => {
				if (this.restoring.has(id) && !ids.includes(id)) ids.splice(this._restoredPosition(position, ids), 0, id);
			});
			return ids;
		}
		startRestore(ids) {
			ids.forEach((id) => this.restoring.add(String(id)));
			this.restoreOrder = ids.map(String);
		}
		finishRestore(id) {
			this.restoring.delete(String(id));
		}
		/** Split the field value into the list of unique IDs */
		static parseIds(value) {
			const ids = String(value || "").split(",").map((id) => id.trim()).filter((id) => id);
			return [...new Set(ids)];
		}
		/**
		* Check the file against the syntax of the `accept` attribute.
		* The browser dialog checks it, but drag and drop doesn't.
		*/
		static isAccepted(file, accept) {
			const rules = String(accept || "").split(",").map((rule) => rule.trim().toLowerCase()).filter((rule) => rule && rule !== "*" && rule !== "*/*");
			if (!rules.length) return true;
			const name = (file.name || "").toLowerCase();
			const type = (file.type || "").toLowerCase();
			return rules.some((rule) => {
				if (rule.startsWith(".")) return name.endsWith(rule);
				if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
				return type === rule;
			});
		}
	};
	// ckanext/files_upload_widget/assets/ts/part-selection.ts
	/**
	* The files the user has selected: adding local files and URLs, the list of selected
	* files, the field value, restoring the saved value and protecting from an
	* accidental form submission.
	*
	* Methods of the `file-upload-widget` CKAN module, see widget.ts.
	*/
	var SelectionPart = class {
		_preventDropDefaults(e) {
			e.preventDefault();
			e.stopPropagation();
		}
		_highlightDropZone() {
			this.dropZoneArea.addClass("active");
		}
		_unhighlightDropZone() {
			this.dropZoneArea.removeClass("active");
		}
		_onDropFile(e) {
			if (this._isFileNumLimitReached(e)) return;
			const original = e.originalEvent;
			this._addLocalFiles(Array.from(original?.dataTransfer?.files || []));
		}
		/**
		* Pasting into the modal: files and images from the clipboard are
		* added as local files, a pasted URL is added as a URL item. Text
		* pasted into an input stays in the input.
		*/
		_onPaste(e) {
			const data = (e.originalEvent || e).clipboardData;
			if (!data) return;
			const files = Array.from(data.files || []);
			if (files.length) {
				e.preventDefault();
				if (this._isFileNumLimitReached(e)) return;
				this._addLocalFiles(files.map((file, i) => file.name && !/^image\.\w+$/i.test(file.name) ? file : new File([file], pastedFileName(file.type, i), { type: file.type })));
				return;
			}
			if (this.options.disableUrl || $(e.target).is("input, textarea")) return;
			const url = parseUrl(data.getData("text/plain"));
			if (!url) return;
			e.preventDefault();
			if (this._isFileNumLimitReached(e)) return;
			this._registerItem({
				id: generateUUID4(),
				name: url,
				size: 0,
				type: TYPE.url
			});
		}
		_onFileSelected(e) {
			this._addLocalFiles(Array.from(e.target.files || []));
			this.fileInput.val("");
		}
		/** Validate and register files selected on user's device. */
		_addLocalFiles(files) {
			if (!files.length) return;
			const slots = this.state.slotsLeft();
			if (files.length > slots) {
				error({ message: _("You can't upload more files than the limit (%(limit)s). Select not more than %(left)s file(s).", {
					limit: this.state.maxFiles,
					left: slots
				}) });
				return;
			}
			const maxSize = Number(this.options.maxSize) || 0;
			files.forEach((file) => {
				if (maxSize && file.size > maxSize) return error({
					title: file.name,
					message: _("The file is too large. The maximum size is %(size)s.", { size: formatFileSize(maxSize) })
				});
				if (!Selection.isAccepted(file, this.fileInput.attr("accept"))) return error({
					title: file.name,
					message: _("This type of file is not allowed.")
				});
				file.id = generateUUID4();
				file.fuw_type = TYPE.file;
				this._registerItem({
					id: file.id,
					name: file.name,
					size: file.size,
					type: TYPE.file,
					contentType: file.type,
					signature: `${file.name}:${file.size}:${file.lastModified}`,
					file,
					previewUrl: isImageContentType(file.type) ? URL.createObjectURL(file) : null
				});
			});
		}
		_onUrlImport(e) {
			if (this._isFileNumLimitReached(e)) return;
			const input = this.urlInput.get(0);
			const fileUrl = input.value.trim();
			if (fileUrl.length && input.checkValidity()) {
				input.value = "";
				this._registerItem({
					id: generateUUID4(),
					name: fileUrl,
					size: 0,
					type: TYPE.url
				});
			} else {
				input.focus();
				input.reportValidity();
			}
		}
		/**
		* Add a not yet uploaded file to the selection and show it.
		*
		* @returns whether the item was added
		*/
		_registerItem(item) {
			if (this.state.single && !this.state.isDuplicate(item)) this._discardUnsavedItems();
			const stored = this._addFileItem(item);
			if (!stored) {
				this._revokePreview(item);
				return false;
			}
			this._disableUrlWindow();
			this._disableMediaWindow();
			this._toggleSelectedFilesButton();
			this._openSelectionWindow();
			if (this.state.single) this._uploadFile(stored.id);
			return true;
		}
		/**
		* Single file mode: a file that is already saved (from the gallery) takes
		* the place of the current one. Nothing is touched if the item is a
		* duplicate and will be rejected.
		*/
		_replaceCurrentFile(item) {
			if (!this.state.single || this.state.isDuplicate(item)) return;
			this.state.clear().forEach((removed) => this._forgetItem(removed));
			this._updateFileIdsInput();
		}
		/**
		* Single file mode: the file is uploaded, it replaces everything else.
		* Until then the saved file stayed in the field value.
		*/
		_keepOnlyItem(id) {
			this.state.keepOnly(id).forEach((removed) => this._forgetItem(removed));
			this._toggleSelectedFilesButton();
		}
		/** Remove the selected files that are not saved and not being uploaded. */
		_discardUnsavedItems() {
			this.state.discardUnsaved().forEach((item) => this._forgetItem(item));
		}
		/**
		* An item is removed from the selection: drop its element and free what
		* it holds, the local preview and an incomplete multipart upload.
		*/
		_forgetItem(item) {
			this._revokePreview(item);
			this._discardIncompleteUpload(item);
			this._getFileItemById(item.id).remove();
		}
		/**
		* Add an item to the state and to the list of selected files
		*
		* @returns the stored item, null if it was rejected
		*/
		_addFileItem(item) {
			const stored = this.state.add(item);
			if (!stored) {
				error({
					title: item.name,
					message: _("File has already been selected.")
				});
				return null;
			}
			const el = $(selectedItem(stored, this.viewContext));
			const next = this.state.items[this.state.items.indexOf(stored) + 1];
			const nextEl = next ? this._getFileItemById(next.id) : $();
			if (nextEl.length) nextEl.before(el);
			else this.selectedFilesContainer.append(el);
			return stored;
		}
		_revokePreview(item) {
			if (item?.previewUrl) {
				URL.revokeObjectURL(item.previewUrl);
				item.previewUrl = null;
			}
		}
		_getFileItemById(fileId) {
			return this.el.find(this.const.selectedFileItem).filter((_i, el) => el.getAttribute(this.const.attrFileId) === String(fileId));
		}
		_onRemoveSelectedFile(e) {
			const fileEl = $(e.target).closest(this.const.selectedFileItem);
			const removed = this.state.remove(fileEl.attr(this.const.attrFileId));
			if (!removed) return;
			this._revokePreview(removed);
			this._discardIncompleteUpload(removed);
			fileEl.remove();
			this._toggleFileSelectionWindow(this.state.count() > 0);
			this._toggleSelectedFilesButton();
			if (this.state.count() > 0) this.closeSelectedFilesBtn.get(0)?.focus();
			else this._focusCurrentWindow();
			if (removed.uploaded) this._updateFileIdsInput();
		}
		_onDiscardSelectedFiles() {
			this._discardUnsavedItems();
			if (this.state.count() === 0) this._onCloseSelectedFiles();
			this._toggleSelectedFilesButton();
		}
		/** Prevent silent loss of the files that were not uploaded. */
		_onFormSubmit(e) {
			if (!this.state.unsaved().length) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			warning({
				title: _("Some files are not uploaded"),
				message: _("Upload or remove the selected files before saving the form.")
			});
		}
		/**
		* Update the field value and the counter on the upload button.
		*
		* We are doing it on:
		*  - selecting a file from media gallery
		*  - removing a selected file
		*  - uploading a file
		*/
		_updateFileIdsInput() {
			this.fileIdsInput.val(this.state.ids().join(","));
			this._updateUploadedFilesCounter();
		}
		_updateUploadedFilesCounter() {
			const count = Selection.parseIds(this.fileIdsInput.val()).length;
			toggle(this.uploadedFilesCounter, count);
			this.uploadedFilesCounter.text(count);
		}
		/** Recreate selected files from the field value on script init */
		_recreateSelectedFiles() {
			const ids = Selection.parseIds(this.fileIdsInput.val());
			this.state.startRestore(ids);
			this._toggleSelectedFilesButton();
			ids.forEach((fileId) => {
				this.api.showFile(fileId).then((file) => {
					if (!this.state.restoring.has(String(fileId))) return;
					this.state.finishRestore(fileId);
					this._addFileItem({
						id: file.id,
						name: file.name,
						size: file.size,
						type: TYPE.file,
						uploaded: true,
						contentType: file.content_type
					});
					this._toggleSelectedFilesButton();
				}, (error$2) => {
					if (error$2.notFound) {
						this._removeMissingFile(fileId);
						error({ message: _("File with id %(id)s was not found.", { id: fileId }) });
					} else error({ message: _("File with id %(id)s cannot be loaded.", { id: fileId }) });
				});
			});
		}
		/**
		* If the file was removed from the server, we need to remove it from
		* the field value and the selected files list.
		*
		* This shouldn't be a really common situation, but it can happen if
		* the file was removed from the server by an admin. Or we're syndicating
		* the data from another CKAN instance and the file with the same id
		* doesn't exist for an obvious reason.
		*/
		_removeMissingFile(fileId) {
			this.state.finishRestore(fileId);
			this._updateFileIdsInput();
			this._toggleSelectedFilesButton();
		}
	};
	// ckanext/files_upload_widget/assets/ts/adapters.ts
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
	/** Text of an HTTP error, for the people */
	function httpMessage(request) {
		if (request.status === 413) return _("The file is too large for the server.");
		return request.status ? `${request.status} ${request.statusText}`.trim() : _("The server cannot be reached.");
	}
	function parseJson(text) {
		try {
			return {
				ok: true,
				value: JSON.parse(text)
			};
		} catch {
			return { ok: false };
		}
	}
	var hardened = /* @__PURE__ */ new WeakMap();
	function harden(Base) {
		const known = hardened.get(Base);
		if (known) return known;
		class Hard extends Base {
			constructor(..._args) {
				super(..._args);
				this._file = null;
				this._aborted = false;
				this._requests = /* @__PURE__ */ new Set();
			}
			upload(file, params) {
				this._file = file;
				return super.upload(file, params);
			}
			resume(file, id) {
				this._file = file;
				return super.resume(file, id);
			}
			abort() {
				this._aborted = true;
				this._requests.forEach((request) => request.abort());
				if (this._file && this.pause) this.pause(this._file);
			}
			dispatchEvent(event) {
				return this._aborted ? false : super.dispatchEvent(event);
			}
			_error(message) {
				this._emit("error", { message });
			}
			_fail(reasons) {
				this._emit("fail", { reasons });
			}
			_emit(type, detail) {
				this.dispatchEvent(new CustomEvent(type, { detail: {
					file: this._file,
					...detail
				} }));
			}
			/**
			* Remember the request so it can be aborted, and end the upload if
			* the answer is not JSON: the adapter would wait for it forever.
			*/
			_track(request) {
				this._requests.add(request);
				request.addEventListener("loadend", () => this._requests.delete(request));
				request.addEventListener("load", () => {
					if (parseJson(request.responseText).ok) return;
					if (request.status >= 400 && request.status < 500) this._fail({ upload: [httpMessage(request)] });
					else this._error(httpMessage(request));
				});
			}
			_sendRequest(request, ...rest) {
				this._track(request);
				return super._sendRequest(request, ...rest);
			}
			/** Report a failed part, `upload` and `resume` don't. */
			_doUpload(file, info) {
				return Promise.resolve().then(() => super._doUpload(file, info)).catch((err) => {
					if (err && typeof err === "object" && !(err instanceof Error)) this._fail(err);
					else this._error(err instanceof Error ? err.message : String(err ?? ""));
				});
			}
			_initializeUpload(file, params) {
				const data = new FormData();
				data.append("name", file.name);
				data.append("size", String(file.size));
				data.append("content_type", file.type || "application/octet-stream");
				data.append("sample", file.slice(0, 2048));
				Object.entries(params).forEach(([key, value]) => data.append(key, value));
				return this._call(this.settings.uploadAction, data, { detached: true }).then((info) => {
					const id = info?.id;
					if (this._aborted && id) this._call("files_file_delete", { id }).catch(() => {});
					return info;
				});
			}
			_showUpload(id) {
				return this._call("files_multipart_refresh", { id });
			}
			_completeUpload(info) {
				return this._call("files_multipart_complete", {
					...this.settings.completePayload,
					id: info.id
				});
			}
			/**
			* Call an API action. Resolves with the result. Rejects with the
			* validation errors(an object) when the API refused the call, with a
			* message(a string) when it didn't answer. This is what the adapter
			* expects: it reports the first as `fail`, the second as `error`.
			*
			* @param opts.detached - `abort` doesn't stop the request
			*/
			_call(action, payload, { detached = false } = {}) {
				return new Promise((resolve, reject) => {
					const request = new XMLHttpRequest();
					if (!detached) {
						this._requests.add(request);
						request.addEventListener("loadend", () => this._requests.delete(request));
					}
					request.addEventListener("error", () => reject(httpMessage(request)));
					request.addEventListener("load", () => {
						const answer = parseJson(request.responseText);
						if (!answer.ok || !answer.value || typeof answer.value !== "object") reject(httpMessage(request));
						else if (answer.value.success) resolve(answer.value.result);
						else reject(answer.value.error || { upload: [httpMessage(request)] });
					});
					request.open("POST", this.sandbox.client.url(`/api/action/${action}`));
					if (this.csrfToken) request.setRequestHeader("X-CSRFToken", this.csrfToken);
					if (payload instanceof FormData) request.send(payload);
					else {
						request.setRequestHeader("Content-Type", "application/json");
						request.send(JSON.stringify(payload));
					}
				});
			}
		}
		const result = Hard;
		hardened.set(Base, result);
		return result;
	}
	// ckanext/files_upload_widget/assets/ts/queue.ts
	/** Runs at most `limit` tasks at once, the others wait for their turn in order. */
	var TaskQueue = class {
		/** @param limit - 0 means no limit */
		constructor(limit) {
			this.waiting = [];
			this.active = /* @__PURE__ */ new Set();
			this.limit = limit > 0 ? limit : 1e400;
		}
		/** Add a task. It starts right away if there is a free slot. */
		add(id, run) {
			this.waiting.push({
				id,
				run
			});
			this._next();
		}
		isWaiting(id) {
			return this.waiting.some((task) => task.id === id);
		}
		/**
		* Drop a task that hasn't started. A running task is stopped by its own
		* means, its slot is free when its promise settles.
		*
		* @returns whether the task was waiting
		*/
		remove(id) {
			const before = this.waiting.length;
			this.waiting = this.waiting.filter((task) => task.id !== id);
			return this.waiting.length !== before;
		}
		_next() {
			while (this.active.size < this.limit && this.waiting.length) {
				const task = this.waiting.shift();
				let done;
				this.active.add(task);
				try {
					done = Promise.resolve(task.run());
				} catch (err) {
					done = Promise.reject(err);
				}
				done.catch(() => {}).finally(() => {
					this.active.delete(task);
					this._next();
				});
			}
		}
	};
	/** Resolves after `ms`, rejects with an `AbortError` as soon as the signal is aborted. */
	function wait(ms, signal) {
		return new Promise((resolve, reject) => {
			const abort = () => {
				clearTimeout(timer);
				reject(new DOMException("The wait is canceled", "AbortError"));
			};
			const timer = setTimeout(() => {
				signal?.removeEventListener("abort", abort);
				resolve();
			}, ms);
			if (signal?.aborted) return abort();
			signal?.addEventListener("abort", abort, { once: true });
		});
	}
	// ckanext/files_upload_widget/assets/ts/transfer.ts
	var UploadError = class extends Error {
		constructor(message, retryable, reasons = {}) {
			super(message);
			this.name = "UploadError";
			this.retryable = retryable;
			this.reasons = reasons;
		}
	};
	var isAbort = (err) => err instanceof DOMException && err.name === "AbortError";
	/**
	* Upload the file with a fresh adapter.
	*
	* @returns the created file. Rejects with an {@link UploadError}, or with an
	*   `AbortError` when the signal is aborted.
	*/
	function transfer(adapter, file, opts) {
		return new Promise((resolve, reject) => {
			let ended = false;
			const listeners = {
				progress: (e) => opts.onProgress?.(e.detail.loaded, e.detail.total),
				multipartid: (e) => e.detail.id && opts.onUploadId?.(e.detail.id),
				finish: (e) => end(() => resolve(e.detail.result)),
				fail: (e) => end(() => reject(new UploadError("rejected", false, e.detail.reasons || {}))),
				error: (e) => end(() => reject(new UploadError(e.detail.message || "", true)))
			};
			const onAbort = () => {
				adapter.abort();
				end(() => reject(new DOMException("The upload is canceled", "AbortError")));
			};
			function end(settle) {
				if (ended) return;
				ended = true;
				Object.entries(listeners).forEach(([type, fn]) => adapter.removeEventListener(type, fn));
				opts.signal.removeEventListener("abort", onAbort);
				settle();
			}
			if (opts.signal.aborted) return onAbort();
			Object.entries(listeners).forEach(([type, fn]) => adapter.addEventListener(type, fn));
			opts.signal.addEventListener("abort", onAbort);
			try {
				const started = opts.resumeId && adapter.resume ? adapter.resume(file, opts.resumeId) : adapter.upload(file, {});
				Promise.resolve(started).catch((err) => end(() => reject(new UploadError(err instanceof Error ? err.message : String(err ?? ""), true))));
			} catch (err) {
				end(() => reject(new UploadError(err instanceof Error ? err.message : String(err), true)));
			}
		});
	}
	// ckanext/files_upload_widget/assets/ts/part-upload.ts
	/**
	* Uploading selected files through the ckanext-files adapters: a few at a
	* time, with progress, retries of the failed requests, cancelling, and
	* resumable multipart uploads of the big files.
	*
	* Methods of the `file-upload-widget` CKAN module, see widget.ts.
	*/
	var UploadPart = class {
		_onUploadSelectedFile(e) {
			const id = $(e.target).closest(this.const.selectedFileItem).attr(this.const.attrFileId);
			if (id) this._uploadFile(id);
		}
		/** Queue every file that is not uploaded. Only a few of them go at once. */
		_onUploadAllSelectedFiles() {
			this.state.unsaved().forEach((item) => this._uploadFile(item.id));
		}
		_onCancelUpload(e) {
			const id = $(e.target).closest(this.const.selectedFileItem).attr(this.const.attrFileId);
			if (id) this._cancelUpload(id);
		}
		/**
		* Queue an upload of the item. Does nothing if it's already uploaded, or
		* is being uploaded or waits for its turn.
		*/
		_uploadFile(fileId) {
			const item = this.state.find(fileId);
			if (!item || item.uploaded || item.uploading) return;
			let file = item.file;
			if (item.type === TYPE.url) {
				file = new File([item.name], item.name, { type: "text/plain" });
				file.fuw_type = TYPE.url;
				file.id = item.id;
			}
			if (!file) return error({
				title: item.name,
				message: _("The file is not available anymore. Select it again.")
			});
			const controller = new AbortController();
			const upload = file;
			this.state.setUploading(item.id, true);
			this.uploads[item.id] = controller;
			this._toggleUploadControls(item.id, true);
			const bar = $(progress(item, this.viewContext)).get(0);
			this._getFileItemById(item.id).find(this.const.fileProgressContainer).append(bar);
			this.progress[item.id] = bar;
			this._setUploadStatus(item.id, _("Waiting…"));
			this.uploadQueue.add(item.id, () => this._runUpload(item, upload, controller.signal));
		}
		/**
		* Upload the file, try again after a failed request. Waits longer after
		* every failure. Validation errors are not retried: the answer won't change.
		*/
		async _runUpload(item, file, signal) {
			const id = item.id;
			for (let attempt = 0;; attempt++) {
				this._setUploadStatus(id, "");
				this._onUploadProgress(id, 0, 1);
				try {
					const result = await this._transfer(item, file, signal);
					if (!signal.aborted) this._onFinishUpload(id, result);
					return;
				} catch (err) {
					if (signal.aborted || isAbort(err)) return;
					const error = err instanceof UploadError ? err : new UploadError(String(err), true);
					if (!error.retryable || attempt >= this.options.uploadRetries) {
						this._onFailUpload(item, error);
						return;
					}
					const delay = this.options.retryDelay * 2 ** attempt;
					this._setUploadStatus(id, _("Retrying in %(seconds)s s…", { seconds: Math.ceil(delay / 1e3) }));
					try {
						await wait(delay, signal);
					} catch {
						return;
					}
				}
			}
		}
		/** One attempt. A big file goes in parts and continues where the previous attempt stopped. */
		_transfer(item, file, signal) {
			const multipart = item.type !== TYPE.url && this._usesMultipart(file);
			return transfer(this._makeAdapter(item.type === TYPE.url ? "url" : multipart ? "multipart" : "file"), file, {
				signal,
				resumeId: multipart ? item.uploadId : null,
				onProgress: (loaded, total) => this._onUploadProgress(item.id, loaded, total),
				onUploadId: (uploadId) => {
					item.uploadId = uploadId;
				}
			});
		}
		/**
		* Big files are uploaded in parts, if the storage supports it. The
		* template tells the threshold, 0 when the storage can't do it.
		*/
		_usesMultipart(file) {
			const threshold = Number(this.options.multipartThreshold) || 0;
			return threshold > 0 && file.size >= threshold && !!this.sandbox.files.adapters.Multipart;
		}
		/** A new adapter for every attempt: an adapter keeps the state of its upload. */
		_makeAdapter(kind) {
			const { Standard, Multipart } = this.sandbox.files.adapters;
			if (kind === "multipart") return new (harden(Multipart))({ uploadAction: this.options.multipartAction });
			return new (harden(Standard))({ uploadAction: kind === "url" ? this.options.uploadLinkAction : this.options.uploadAction });
		}
		/** Stop the upload of the item, or take it out of the queue. The file stays selected. */
		_cancelUpload(fileId) {
			const controller = this.uploads[fileId];
			const item = this.state.find(fileId);
			if (!controller || !item) return;
			controller.abort();
			this.uploadQueue.remove(fileId);
			this._endUpload(fileId);
			this._discardIncompleteUpload(item);
			announce(_("The upload of %(name)s is canceled.", { name: item.name }));
		}
		/** The part of a multipart upload that is already on the server is not needed anymore. */
		_discardIncompleteUpload(item) {
			const uploadId = item.uploadId;
			item.uploadId = null;
			if (uploadId) this.api.deleteFile(uploadId).catch(() => {});
		}
		_onUploadProgress(fileId, loaded, total) {
			const bar = this.progress[fileId];
			if (bar && total) bar.value = loaded / total;
		}
		_removeProgress(fileId) {
			const bar = this.progress[fileId];
			if (bar) {
				bar.remove();
				delete this.progress[fileId];
			}
		}
		/** Text next to the file size: waiting for its turn, retrying. */
		_setUploadStatus(fileId, text) {
			this._getFileItemById(fileId).find(".fuw-selected-files--file-status").text(text);
		}
		/**
		* While the file is being uploaded only the cancel button is shown. The
		* focus moves with the button that was pressed, if it disappears.
		*/
		_toggleUploadControls(fileId, uploading) {
			const fileItem = this._getFileItemById(fileId);
			const control = fileItem.find(this.const.selectedFileControl);
			const hadFocus = !!document.activeElement && control.has(document.activeElement).length > 0;
			const upload = control.find(".file-tile--file-upload");
			const cancel = control.find(".file-tile--file-cancel");
			const remove = control.find(".file-tile--file-remove");
			fileItem.attr(this.const.attrFileUploading, String(uploading));
			toggle(upload, !uploading);
			toggle(remove, !uploading);
			toggle(cancel, uploading);
			if (hadFocus) (uploading ? cancel : upload.length ? upload : remove).get(0)?.focus();
		}
		/** The upload is over, successful or not: back to the selected file. */
		_endUpload(fileId) {
			delete this.uploads[fileId];
			this._removeProgress(fileId);
			this._setUploadStatus(fileId, "");
			this.state.setUploading(fileId, false);
			this._toggleUploadControls(fileId, false);
		}
		/**
		* The file is uploaded: the pseudo ID is replaced with the real file id,
		* and the gallery must be refreshed on its next opening.
		*/
		_onFinishUpload(pseudoId, result) {
			const fileItem = this._getFileItemById(pseudoId);
			this._endUpload(pseudoId);
			this._revokePreview(this.state.find(pseudoId));
			const item = this.state.markUploaded(pseudoId, result);
			if (item) {
				const hadFocus = !!document.activeElement && fileItem.has(document.activeElement).length > 0;
				fileItem.attr(this.const.attrFileId, item.id).attr(this.const.attrFileUploaded, "true").attr(this.const.attrFileSize, item.size);
				fileItem.find(".file-tile--file-upload, .file-tile--file-cancel").remove();
				show$1(fileItem.find(".file-tile--file-remove"));
				fileItem.find(".fuw-selected-files--file-size").text(formatFileSize(item.size));
				if (hadFocus && !fileItem.has(document.activeElement).length) fileItem.find(".file-tile--file-remove").get(0)?.focus();
				if (isImageContentType(result.content_type)) fileItem.find(".file-tile--file-icon object").attr("data", this.api.downloadUrl(item.id));
			}
			if (item && this.state.single) this._keepOnlyItem(item.id);
			this._updateFileIdsInput();
			this.galleryStale = true;
			success({
				title: result.name,
				message: _("File has been uploaded.")
			});
			if (this.state.single) this._finishSingle();
		}
		/**
		* The upload has failed for good. The file stays selected, the user can
		* try again. After a refusal of the API, the next attempt starts over.
		*/
		_onFailUpload(item, error$1) {
			error({
				title: item.name,
				message: error$1.retryable ? _("The upload has failed. Check the connection and try again.") : _("An error occurred while uploading the file.")
			});
			Object.entries(error$1.reasons).forEach(([key, value]) => {
				if (!key.startsWith("__")) error({ message: `${key}: ${formatReason(value)}` });
			});
			if (!error$1.retryable) this._discardIncompleteUpload(item);
			this._endUpload(item.id);
		}
		/** Stop everything, the widget is gone. */
		_abortUploads() {
			Object.values(this.uploads).forEach((controller) => controller.abort());
			this.uploads = {};
			this.uploadQueue.waiting = [];
		}
	};
	// ckanext/files_upload_widget/assets/ts/widget.ts
	/**
	* The `file-upload-widget` CKAN module: options, finding the elements and
	* binding the events. The behaviour is implemented by the parts that are mixed
	* in (part-*.ts), on top of the state (state.ts), the templates (views.ts) and
	* the API client (api.ts).
	*
	* A part is a class whose methods declare `this: Widget`. The classes are
	* never instantiated: their methods are copied into the properties of the
	* module, so `this` is the module instance, and `Widget` describes all of it.
	*/
	var CONST = {
		fileInputButton: ".btn-file-input",
		urlInputButton: ".btn-url-input",
		mediaInputButton: ".btn-media-input",
		modal: ".modal",
		status: ".fuw-status",
		mainWindowBlock: ".fuw-main-window",
		urlInputBlock: ".fuw-url-input",
		mediaInputBlock: ".fuw-media-input",
		selectedBlock: ".fuw-selected-files",
		cancelBtn: ".fuw-cancel-btn",
		discardBtn: ".fuw-discard-btn",
		uploadAllSelectedBtn: ".fuw-upload-all-btn",
		closeSelectedFilesBtn: ".fuw-close-selected-btn",
		openSelectedFilesBtn: ".fuw-open-selected-btn",
		mediaSelectBtn: ".fuw-media-select-btn",
		dropZone: ".fuw-main-window__dropzone",
		selectedFiles: ".fuw-selected-files--list",
		mediaFilesContainer: ".fuw-media-input--files",
		mediaFilesEmptyContainer: ".fuw-media-input--empty",
		mediaWindowFooter: ".modal-footer--media",
		selectedFileItem: "li.fuw-selected-file",
		mediaFileItem: "li.files--file-item",
		fileProgressContainer: ".fuw-selected-files--progress",
		uploadedFilesCounter: ".fuw-uploaded-files-counter",
		selectedFileControl: ".fuw-selected-files--file-control",
		reorderHandle: ".fuw-selected-files--handle",
		attrFileName: "fuw-file-name",
		attrFileId: "fuw-file-id",
		attrFileSize: "fuw-file-size",
		attrFileUploaded: "fuw-file-uploaded",
		attrFileUploading: "fuw-file-uploading",
		attrContentType: "fuw-file-content-type",
		type: TYPE
	};
	var OPTIONS = {
		instanceId: null,
		fileDownloadPath: "/files/download",
		maxFiles: 0,
		maxSize: 0,
		disableUrl: false,
		disableMedia: false,
		galleryPageSize: 30,
		searchDelay: 300,
		uploadAction: "file_widget_file_create",
		uploadLinkAction: "file_widget_link_create",
		multipartAction: "file_widget_multipart_start",
		multipartThreshold: 0,
		uploadConcurrency: 3,
		uploadRetries: 3,
		retryDelay: 1e3
	};
	var bound = (method) => method;
	var bodyDropGuardBound = false;
	var Core = class {
		initialize() {
			$.proxyAll(this, /_/);
			if (!this.options.instanceId) {
				console.error("file-upload-widget: instance ID is required");
				return;
			}
			this.state = new Selection({ maxFiles: this.options.maxFiles });
			this.el.toggleClass("fuw-single", this.state.single);
			this.api = new Api(this.sandbox.client, { downloadPath: this.options.fileDownloadPath });
			this.viewContext = {
				t: _,
				downloadUrl: (id) => this.api.downloadUrl(id)
			};
			this.progress = {};
			this.uploads = {};
			this.uploadQueue = new TaskQueue(Number(this.options.uploadConcurrency) || 0);
			this.galleryStale = true;
			this.galleryQuery = "";
			this.galleryLoaded = 0;
			this.galleryRequest = 0;
			this.searchTimer = void 0;
			this._returnFocusTo = null;
			this.reorderDrag = null;
			this._findElements();
			this._bindEvents();
			this._bindStatus();
			if (this.options.disableUrl) {
				hide(this.urlInputBtn).off();
				this.urlWindow.empty();
			}
			if (this.options.disableMedia) {
				hide(this.mediaInputBtn).off();
				this.mediaWindow.empty();
			}
			this._recreateSelectedFiles();
			this._updateUploadedFilesCounter();
		}
		teardown() {
			if (!this.state) return;
			this._abortUploads();
			this.state.items.forEach((item) => {
				this._revokePreview(item);
				this._discardIncompleteUpload(item);
			});
			this.el.off("paste", bound(this._onPaste));
			this.el.off("focusin", bound(this._bindStatus));
			this.el.closest("form").off("submit", bound(this._onFormSubmit));
			$(document).off(this._reorderNamespace());
		}
		_bindStatus() {
			bindRegion(this.statusEl.get(0));
		}
		_findElements() {
			const find = (selector) => this.el.find(selector);
			const c = this.const;
			this.modalEl = find(c.modal);
			this.statusEl = find(c.status);
			this.baseContent = this.modalEl.find(".modal-content").not(c.selectedBlock);
			this.fileInputBtn = find(c.fileInputButton);
			this.urlInputBtn = find(c.urlInputButton);
			this.mediaInputBtn = find(c.mediaInputButton);
			this.mainWindow = find(c.mainWindowBlock);
			this.urlWindow = find(c.urlInputBlock);
			this.mediaWindow = find(c.mediaInputBlock);
			this.mediaWindowFooter = find(c.mediaWindowFooter);
			this.selectionWindow = find(c.selectedBlock);
			this.fileIdsInput = find(".fuw-value-input");
			this.fileSearchInput = find(".fuw-media-input--search");
			this.mediaSelectBtn = find(c.mediaSelectBtn);
			this.cancelFileSelectBtn = find(".btn-cancel-file-select");
			this.dropZoneArea = find(c.dropZone);
			this.fileInput = find("input[type=\"file\"]");
			this.urlInput = this.urlWindow.find("input");
			this.selectedFilesContainer = find(c.selectedFiles);
			this.urlImportBtn = this.urlWindow.find(".btn-url-import");
			this.mediaFilesContainer = find(c.mediaFilesContainer);
			this.mediaFilesEmptyContainer = find(c.mediaFilesEmptyContainer);
			this.mediaMoreBtn = find(".fuw-media-input--more");
			this.uploadedFilesCounter = find(c.uploadedFilesCounter);
			this.cancelBtn = find(c.cancelBtn);
			this.discardBtn = find(c.discardBtn);
			this.closeSelectedFilesBtn = find(c.closeSelectedFilesBtn);
			this.openSelectedFilesBtn = find(c.openSelectedFilesBtn);
			this.uploadAllSelectedBtn = find(c.uploadAllSelectedBtn);
		}
		_bindEvents() {
			this.fileInputBtn.on("click", bound(this._onFileInputTriggered));
			this.modalEl.on("keydown", bound(this._onModalKeydown));
			this.modalEl.get(0)?.addEventListener("shown.bs.modal", bound(this._onModalShown));
			this.modalEl.on("shown.bs.modal", bound(this._onModalShown));
			this.el.on("focusin", bound(this._bindStatus));
			this.urlInputBtn.on("click", bound(this._onUrlInputTriggered));
			this.cancelBtn.on("click", bound(this._onCancelAction));
			this.fileSearchInput.on("input", bound(this._onFileSearch));
			this.mediaMoreBtn.on("click", bound(this._onLoadMoreFiles));
			this.urlImportBtn.on("click", bound(this._onUrlImport));
			this.urlInput.on("keydown", bound(this._onUrlKeydown));
			this.fileSearchInput.on("keydown", bound(this._onSearchKeydown));
			this.mediaInputBtn.on("click", bound(this._onMediaInputTriggered));
			this.mediaSelectBtn.on("click", bound(this._onMediaFilesSelected));
			this.cancelFileSelectBtn.on("click", bound(this._onCancelMediaFileSelect));
			this.discardBtn.on("click", bound(this._onDiscardSelectedFiles));
			this.uploadAllSelectedBtn.on("click", bound(this._onUploadAllSelectedFiles));
			this.closeSelectedFilesBtn.on("click", bound(this._onCloseSelectedFiles));
			this.fileInput.on("change", bound(this._onFileSelected));
			this.openSelectedFilesBtn.on("click", bound(this._onOpenSelectedFiles));
			this.el.closest("form").on("submit", bound(this._onFormSubmit));
			this.selectionWindow.on("click", ".file-tile--file-remove", bound(this._onRemoveSelectedFile));
			this.selectionWindow.on("click", ".file-tile--file-upload", bound(this._onUploadSelectedFile));
			this.selectionWindow.on("click", ".file-tile--file-cancel", bound(this._onCancelUpload));
			this.selectionWindow.on("pointerdown", this.const.reorderHandle, bound(this._onReorderStart));
			this.selectionWindow.on("keydown", this.const.reorderHandle, bound(this._onReorderKeydown));
			this.mediaFilesContainer.on("change", "li.files--file-item input", bound(this._onMediaFileCheck));
			this.el.on("paste", bound(this._onPaste));
			this.dropZoneArea.on("drop", bound(this._onDropFile));
			this.dropZoneArea.on("dragenter dragover dragleave drop", bound(this._preventDropDefaults));
			this.dropZoneArea.on("dragenter dragover", bound(this._highlightDropZone));
			this.dropZoneArea.on("dragleave drop", bound(this._unhighlightDropZone));
			if (!bodyDropGuardBound) {
				bodyDropGuardBound = true;
				[
					"dragenter",
					"dragover",
					"dragleave",
					"drop"
				].forEach((name) => document.body.addEventListener(name, (e) => e.preventDefault()));
			}
		}
	};
	var PARTS = [
		Core,
		NavigationPart,
		SelectionPart,
		UploadPart,
		GalleryPart,
		ReorderPart
	];
	/** Methods of all the parts, refusing a name that is defined twice */
	function collectMethods() {
		const methods = {};
		PARTS.forEach((part) => {
			Object.getOwnPropertyNames(part.prototype).filter((name) => name !== "constructor").forEach((name) => {
				if (name in methods) throw new Error(`file-upload-widget: ${name} is defined twice`);
				methods[name] = part.prototype[name];
			});
		});
		return methods;
	}
	window.ckan.module("file-upload-widget", (_$, translate, i18n) => {
		setTranslate((text, params) => {
			if (i18n && typeof i18n._ === "function") return i18n._(text, params);
			const translated = translate(text);
			return fmt(typeof translated === "object" && typeof translated.fetch === "function" ? translated.fetch() : String(translated), params);
		});
		return {
			const: CONST,
			options: { ...OPTIONS },
			...collectMethods()
		};
	});
})();

