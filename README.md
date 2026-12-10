[![Tests](https://github.com/DataShades/ckanext-files-upload-widget/workflows/Tests/badge.svg?branch=main)](https://github.com/DataShades/ckanext-files-upload-widget/actions)

# ckanext-files-upload-widget

A [ckanext-scheming](https://github.com/ckan/ckanext-scheming) form widget that
stores uploaded files via [ckanext-files](https://github.com/DataShades/ckanext-files).
The field value is a comma-separated list of file IDs.

Users can:

- upload files from their device: browse, drag and drop or paste;
- import a file by URL;
- pick files uploaded before from a media gallery, with search;
- upload several files at once, with progress. A few files go at a time, the
  rest wait for their turn;
- cancel an upload. A failed request is retried, and big files are uploaded in
  parts, so an interrupted upload continues where it stopped;
- change the order of the files, by dragging or with the keyboard.

| Upload from the device, a URL or the gallery | Several files at once, with progress |
| :---: | :---: |
| ![The upload window](docs/screenshots/upload.png) | ![Files being uploaded](docs/screenshots/progress.png) |
| **Pick files uploaded before** | **Put them in order** |
| ![The media gallery with search](docs/screenshots/gallery.png) | ![The selected files](docs/screenshots/selected.png) |

The files on the dataset page:

![Files on the dataset page](docs/screenshots/dataset.png)

> This widget used to be shipped inside ckanext-files. See [Migration](#migration).

## Requirements

| CKAN version   | Compatible?   |
| -------------- | ------------- |
| 2.10 and older | not supported |
| 2.11           | yes           |
| 2.12           | yes           |

Requires `ckanext-files>=1.4.0` and `ckanext-scheming`.

## Installation

```sh
pip install ckanext-files-upload-widget
```

```ini
ckan.plugins = ... scheming_datasets files files_upload_widget
```

Then use the snippets in a scheming schema:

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
| `ckanext.files_upload_widget.storage` | `default` | ckanext-files storage for files uploaded from the device. |
| `ckanext.files_upload_widget.link_storage` | `link` | ckanext-files storage (`files:link` type) for files imported by URL. |
| `ckanext.files_upload_widget.multipart_threshold` | `52428800` (50 MiB) | Files of this size and bigger are uploaded in parts. `0` turns it off. See [Big files](#big-files). |

The storages are not created for you. A user can use the widget only if
ckanext-files allows them to upload into these storages, e.g. with the
`authenticated_uploads` settings or the `files_permission_manage_files` permission.

## Try it

`ckanext/files_upload_widget/examples/demo_dataset.yaml` is a dataset schema with
a few widget fields: a single image, up to 3 documents, unlimited attachments and
a data dictionary file.

```ini
ckan.plugins = ... scheming_datasets files files_upload_widget
scheming.dataset_schemas = ckanext.files_upload_widget:examples/demo_dataset.yaml

ckan.files.storage.widget.type = files:fs
ckan.files.storage.widget.path = /path/to/storage/widget
ckan.files.storage.widget.initialize = true
ckan.files.storage.widget_link.type = files:link
ckan.files.authenticated_uploads.allow = true
ckan.files.authenticated_uploads.storages = widget widget_link
ckanext.files_upload_widget.storage = widget
ckanext.files_upload_widget.link_storage = widget_link
```

On CKAN 2.11 the keys start with `ckanext.files.` instead of `ckan.files.`.

The media gallery lists the files of the current user.

## Schema options

### `accept`

Allowed file types, in the syntax of the HTML `accept` attribute: `image/*`,
`.csv,.xlsx`, `application/pdf`. Default: `*`.

### `display_thumbnails`

For `display_snippet`: show images as thumbnails. Default: `true`.

### JavaScript options

Set via `form_attrs` as `data-module-*` attributes. An invalid value falls back to
the default, and an unknown option is reported in the log.

| Attribute | Default | Description |
| :--- | :--- | :--- |
| `data-module-max-files` | `0` | Maximum number of files. `0` means unlimited. `1` turns on the single-file mode: a new file replaces the current one and is uploaded right away. |
| `data-module-max-size` | `0` | Maximum size of a file, in bytes. `0` means no limit. Checked in the browser only, see [below](#size-limit-on-the-server). |
| `data-module-disable-url` | `false` | Hide the URL import. |
| `data-module-disable-media` | `false` | Hide the media gallery. |
| `data-module-upload-action` | `file_widget_file_create` | API action for local files. Use your own to validate files, attach them to an entity or store them elsewhere. |
| `data-module-upload-link-action` | `file_widget_link_create` | API action for URLs. |
| `data-module-upload-concurrency` | `3` | How many files are uploaded at the same time. `0` means all at once. |

### Size limit on the server

Add the `fuw_max_size` validator to enforce `data-module-max-size` when the entity
is saved:

```yaml
- field_name: attachments
  form_snippet: files_upload_widget.html
  validators: ignore_missing unicode_safe fuw_max_size
  form_attrs:
    data-module-max-size: 2097152   # 2 MiB
```

It checks every file of the value, including ones picked from the gallery. A file
imported by URL passes if the remote server didn't report its size. The upload
itself is not stopped: to refuse big files in the storage, set its `max_size`.

## Big files

If the upload storage supports multipart uploads (e.g. `files:s3`),
files from `multipart_threshold` up are sent in parts of 5 MiB. If the connection
drops, the upload continues from the last part that arrived, instead of from the
beginning. Storages without multipart support (`files:fs`, `files:redis`) get every
file in one request. Then make sure the web server accepts requests as big as your
biggest file, e.g. `client_max_body_size` of nginx.

A multipart upload starts with the `file_widget_multipart_start` action. It is
allowed to the same users as `file_widget_file_create`.

A canceled multipart upload is removed. If the user leaves the page in the middle
of an upload, the incomplete file stays among their files.

## Good to know

- A failed request is retried up to 3 times, after 1, 2 and 4 seconds. A file the
  API refuses, for example because of its type, is not retried.
- The form can't be submitted while some selected files are not uploaded or
  are still uploading.
- A saved file that no longer exists is removed from the field. The display
  snippet shows it as "File is not available".
- Files are downloaded through the public link of the storage if it has one,
  otherwise through the CKAN download route. That route checks permissions: with
  a private storage such as `files:fs`, other users see the file but can't
  download it. Use a public storage for files every visitor must get.

## Migration

From the widget that was bundled with ckanext-files (plugin `file_upload_widget`):

1. `pip install ckanext-files-upload-widget`.
2. In `ckan.plugins` replace `file_upload_widget` with `files_upload_widget`.
   **Do not enable both.**
3. Schemas don't change: the snippet, the API actions and the `data-module-*`
   options keep their names.
4. If you include the assets by hand, rename `file_upload_widget/js|css` to
   `files_upload_widget/js|css`.
5. The `default` and `link` storages are still used by default. See
   [Configuration](#configuration) to change them.

## Development

```sh
pip install -e ".[dev]"
pytest -s

npm ci
npm test         # JS tests
npm run build    # compile assets/ts and assets/scss
```

`make help` lists the other shortcuts, including the translation ones.

## License

[AGPL](LICENSE)
