[![Tests](https://github.com/DataShades/ckanext-files-upload-widget/workflows/Tests/badge.svg?branch=main)](https://github.com/DataShades/ckanext-files-upload-widget/actions)

# ckanext-files-upload-widget

A [ckanext-scheming](https://github.com/ckan/ckanext-scheming) form widget that
stores uploaded files via [ckanext-files](https://github.com/DataShades/ckanext-files).
The field value is a comma-separated list of file IDs.

Users can:

- upload files from their device (browse or drag and drop);
- import a file by URL;
- pick files that were uploaded before from a media gallery;
- upload several files at once, with progress tracking.

> This widget used to be shipped inside ckanext-files. See [Migration](#migration).

## Requirements

| CKAN version | Compatible? |
| ------------ | ----------- |
| 2.10 and older | not supported |
| 2.11         | yes  |
| 2.12         | yes  |

The template picks the correct download endpoint for CKAN `>=2.12` and `2.11`.
CI runs the Python tests against CKAN 2.11 and 2.12, the JS tests on Node 24, `ruff` and `pyright`. A `0.1.0`-style tag publishes the package to PyPI (trusted publishing).

Requires `ckanext-files>=1.3.4` and `ckanext-scheming`.

## Installation

```sh
pip install ckanext-files-upload-widget
```

```ini
ckan.plugins = ... scheming_datasets files files_upload_widget
```

Then use the snippet in a scheming schema:

```yaml
- field_name: attachments
  label: Attachments
  form_snippet: files_upload_widget.html
  display_snippet: files_upload_widget.html
  accept: image/*,.pdf
  form_attrs:
    data-module-max-files: 5
```

## Configuration

| Option | Default | Description |
| --- | --- | --- |
| `ckanext.files_upload_widget.storage` | `default` | ckanext-files storage that receives files uploaded from the device. |
| `ckanext.files_upload_widget.link_storage` | `link` | ckanext-files storage (`files:link` type) that registers files imported by URL. |

The widget talks to two API actions, `file_widget_file_create` and
`file_widget_link_create`. They always write into the storages above, so the
client cannot choose a storage, and their auth functions defer to
`files_file_create` for that storage. A user can use the widget only if
ckanext-files allows them to upload into it (e.g. `ckanext.files.authenticated_uploads.*`
settings or the `files_permission_manage_files` permission).

Use your own actions (see `uploadAction`/`uploadLinkAction` below) if the
files must be validated, attached to an entity, or stored elsewhere.

## Try it

`ckanext/files_upload_widget/examples/demo_dataset.yaml` is a dataset schema with four widget
fields: a single image, up to 3 documents, unlimited attachments and a data dictionary file. To use it:

```ini
ckan.plugins = ... scheming_datasets files files_upload_widget
scheming.dataset_schemas = ckanext.files_upload_widget:examples/demo_dataset.yaml

# the widget needs storages (the defaults `default` and `link` are not created for you)
ckan.files.storage.widget.type = files:fs
ckan.files.storage.widget.path = /path/to/storage/widget
ckan.files.storage.widget.initialize = true
ckan.files.storage.widget_link.type = files:link
ckan.files.authenticated_uploads.allow = true
ckan.files.authenticated_uploads.storages = widget widget_link
ckanext.files_upload_widget.storage = widget
ckanext.files_upload_widget.link_storage = widget_link
```

(On CKAN older than 2.12 the keys start with `ckanext.files.` instead of `ckan.files.`.)

The media gallery lists the files of the current user with `files_file_scan`, which
ckanext-files only allows for sysadmins and file owners, so log in as a sysadmin to try it.
Searching by name is done by the server (the `q` parameter of `files_file_scan`, added in
ckanext-files 1.4.0), so this widget needs that version or newer.

## Showing the saved files

`display_snippet: files_upload_widget.html` lists the files of the field on the page of the
entity: an icon or a thumbnail, the name as a link, the extension, the size (and the host of
a file that was imported by URL). A file that no longer exists is shown as "File is not
available" instead of being skipped, so a broken reference is noticed.

```yaml
- field_name: attachments
  form_snippet: files_upload_widget.html
  display_snippet: files_upload_widget.html
  display_thumbnails: false   # an icon for images too. Default: true
```

The link is the public link of the storage if it can make one (a public or cloud storage,
a URL), otherwise the download route of CKAN (`/file/download/<id>`, or
`/files/download/<id>` before CKAN 2.12). **The download route is checked
against the permissions of the file**: with a private storage like `files:fs` only the
owner and file managers can download, everybody else sees the file in the list, but gets
a 404 on the link. For files that every visitor of a public dataset must get, use a public
storage for the widget.

## Schema options

### `accept`

Restricts the types of files, using the syntax of the HTML `accept` attribute
(`image/*`, `.csv,.xlsx`, `application/pdf`). It is enforced for the file
dialog **and** for drag and drop. Default: `*`.

### Size limit on the server

`data-module-max-size` alone is only checked by the browser. Add the `fuw_max_size`
validator to the field to enforce the same limit when the entity is saved:

```yaml
- field_name: attachments
  form_snippet: files_upload_widget.html
  validators: ignore_missing unicode_safe fuw_max_size
  form_attrs:
    data-module-max-size: 2097152   # 2 MiB
```

- Every file of the value is checked, including files picked from the media gallery
  or set through the API. A file that was saved before the limit was lowered has to
  be removed before the entity can be saved again.
- A file imported by URL has the size that the remote server reported. If it
  reported none, the file passes.
- The validator does not stop the upload itself: a rejected file stays in the
  storage. To refuse big uploads, set `max_size` of the storage
  (`ckan.files.storage.<name>.max_size`, or `ckanext.files.*` before CKAN 2.12).

### JavaScript options

Passed via `form_attrs` as `data-module-*` attributes.

| Option | Attribute | Default | Description |
| :--- | :--- | :--- | :--- |
| **maxFiles** | `data-module-max-files` | `0` | Maximum number of files in the field. `0` means unlimited. `1` turns on the single-file mode: a new file replaces the current one and is uploaded right away, with no list to confirm. |
| **maxSize** | `data-module-max-size` | `0` | Maximum size of a file, in bytes. `0` means no limit. Checked in the browser and shown under the drop zone. To enforce it on the server, add the [`fuw_max_size`](#size-limit-on-the-server) validator. |
| **disableUrl** | `data-module-disable-url` | `false` | Hide the URL import. |
| **disableMedia** | `data-module-disable-media` | `false` | Hide the media gallery (and skip loading the list of files). |
| **uploadAction** | `data-module-upload-action` | `file_widget_file_create` | API action for local files. |
| **uploadLinkAction** | `data-module-upload-link-action` | `file_widget_link_create` | API action for URLs. |

`form_attrs` are validated when the form is rendered (`h.fuw_form_attrs`):

- booleans and numbers are normalized (YAML `false` would otherwise reach the
  JS as the truthy string `"False"`);
- invalid values are dropped, so the default applies, and a warning is logged;
- an unknown `data-module-*` option is logged with a "did you mean" hint, so a
  typo such as `data-module-max-file` doesn't go unnoticed.

## Behaviour notes

- Files that are selected but not uploaded block the form submission with a
  warning, instead of being silently dropped. Upload or remove them first.
- IDs from the saved value that no longer exist are removed from the field.
  IDs that cannot be loaded for other reasons (network, permissions) stay in the
  value, so a temporary failure never wipes the field.
- The media gallery is requested when it's opened for the first time (and again
  after an upload), not on every page load. It shows `galleryPageSize` files(30) at
  a time with a "Load more" button, and the search box queries the server
  `searchDelay` ms(300) after the last keystroke. A new search clears the files
  checked in the gallery, loading more doesn't.
- Pressing Enter inside the widget's URL/search inputs doesn't submit the form.

## Accessibility

- The modal keeps Tab inside of it. When the window changes (main, URL,
  gallery, selected files) the focus moves into the new window, and going back
  returns it to the control that was used. While the list of selected files is
  open, the window under it is `inert`.
- Every icon control is a `<button>` with an accessible name.
- Messages are put into a visually hidden `role="status"` element inside of the
  modal, because an open modal hides the toasts from screen readers. Changes of
  the selection and the number of files found in the gallery are announced too.
- The drop zone says which types (`accept`) and which size (`data-module-max-size`)
  are allowed.

## Migration

From the widget that was bundled with ckanext-files (plugin `file_upload_widget`):

1. `pip install ckanext-files-upload-widget`.
2. In `ckan.plugins` replace `file_upload_widget` with `files_upload_widget`.
   **Do not enable both**: they provide the same snippet, API actions and
   `h.fuw_*` helpers.
3. Nothing changes in your schemas. The snippet (`files_upload_widget.html`),
   the API actions (`file_widget_file_create`, `file_widget_link_create`) and the
   JS options (`data-module-*`) keep their names.
4. If you include the assets by hand, rename `file_upload_widget/js|css` to
   `files_upload_widget/js|css`.
5. The widget used the hardcoded `default` and `link` storages, and still does by
   default. To change that use the two `ckanext.files_upload_widget.*` options above.

The extension has a new name so it can be installed next to a ckanext-files that
still bundles the old widget: the Python packages
(`ckanext.file_upload_widget` and `ckanext.files_upload_widget`) do not collide.

## Code layout

The JS is split by responsibility and loaded in this order (`assets/webassets.yml`). There is
no bundler: every file registers itself under `window.fuw`, and the DOM-free ones can also be
`require`d from Node, which is how the tests use them (`npm test`).

| File | Responsibility | Needs DOM |
| --- | --- | --- |
| `fuw-utils.js` | escaping, size/name formatting, icons | no |
| `fuw-state.js` | `Selection`: selected files, limits, duplicates, field value, `accept` rules | no |
| `fuw-views.js` | HTML templates (pure functions, everything is escaped) | no |
| `fuw-api.js` | `files_file_show` / `files_file_scan` calls | no |
| `fuw-notify.js` | toasts: `ckan.toast` on CKAN >= 2.12, a small Bootstrap 5 fallback on 2.11; escapes every message | no |
| `fuw-part-navigation.js` | switching between the windows of the modal, the file limit | yes |
| `fuw-part-selection.js` | local files, URLs, the list of selected files, the field value, restore, submit guard | yes |
| `fuw-part-upload.js` | uploading through the ckanext-files adapters, progress, success/failure | yes |
| `fuw-part-gallery.js` | loading, searching and picking from the media gallery | yes |
| `file-upload-widget.js` | the CKAN module: options, finding elements, binding events; mixes in the parts | yes |

A `fuw-part-*.js` is a factory `($, _) => ({methods})`. The module merges all of them and
refuses to start if two parts define the same method. `bundle.test.js` fails if
`webassets.yml` and the test harness list different scripts.

Toast text is plain text: file names are user controlled and `ckan.toast` renders its text
as HTML, so always show messages through `fuw.notify` (it escapes them), never by calling
`ckan.toast` directly. On CKAN 2.11, which has no `ckan.toast`, `notify` builds the toast
itself with `textContent`.

## Development

```sh
pip install -e ".[dev]"
ruff check .
pyright
pytest -s

npm ci
npm test              # JS tests (jsdom), the same as `make test-js`
npm run build         # compile assets/scss/*.scss into assets/css/
npm run dev           # the same, in watch mode with source maps
```

Translations: the template of the messages is
`ckanext/files_upload_widget/i18n/ckanext-files_upload_widget.pot`. Regenerate it
with `make i18n-extract`, start a language with `make i18n-init locale=de`, update
catalogs with `make i18n-update` and compile them with `make i18n-compile`.
Messages of the JavaScript are extracted too (`_()` and `t()` calls).

`make help` lists the shortcuts (`test-server`, `compile-styles`, `watch-styles`, `changelog`).

## License

[AGPL](LICENSE)
