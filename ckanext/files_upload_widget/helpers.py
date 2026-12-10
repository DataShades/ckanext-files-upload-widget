from __future__ import annotations

import difflib
import logging
import uuid
from collections.abc import Callable, Mapping
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import urlparse

import ckan.plugins.toolkit as tk

from ckanext.files import shared

from ckanext.files_upload_widget import config

__all__ = [
    "fuw_describe_file",
    "fuw_file_details",
    "fuw_form_attrs",
    "fuw_generate_uuid",
    "fuw_multipart_threshold",
    "fuw_split_ids",
]

log = logging.getLogger(__name__)

PREFIX = "data-module-"
RESERVED_ATTRS = {
    "data-module",
    "data-module-instance-id",
    "data-module-file-download-path",
    "data-module-multipart-threshold",
}


class InvalidOptionError(ValueError):
    """The value of a `data-module-*` option cannot be used."""

    expected = "a valid value"

    def __init__(self, value: Any):
        super().__init__(f"expected {self.expected}, got {value!r}")


class NotBooleanError(InvalidOptionError):
    expected = "a boolean"


class NotIntegerError(InvalidOptionError):
    expected = "an integer"


class NegativeIntegerError(InvalidOptionError):
    expected = "a non-negative integer"


class EmptyNameError(InvalidOptionError):
    expected = "a non-empty string"


def _bool(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"

    text = str(value).strip().lower()
    if text in {"true", "1", "yes", "on"}:
        return "true"
    if text in {"false", "0", "no", "off", ""}:
        return "false"

    raise NotBooleanError(value)


def _non_negative_int(value: Any) -> str:
    if isinstance(value, bool):
        raise NotIntegerError(value)

    try:
        number = int(str(value).strip())
    except ValueError:
        raise NotIntegerError(value) from None

    if number < 0:
        raise NegativeIntegerError(value)

    return str(number)


def _name(value: Any) -> str:
    text = str(value).strip()
    if not text:
        raise EmptyNameError(value)

    return text


# data-module-* options understood by the widget(see `options` in the JS) and
# the function that checks and normalizes the value.
OPTIONS: dict[str, Callable[[Any], str]] = {
    f"{PREFIX}max-files": _non_negative_int,
    f"{PREFIX}max-size": _non_negative_int,
    f"{PREFIX}disable-url": _bool,
    f"{PREFIX}disable-media": _bool,
    f"{PREFIX}upload-action": _name,
    f"{PREFIX}upload-link-action": _name,
    f"{PREFIX}upload-concurrency": _non_negative_int,
}


def fuw_generate_uuid() -> str:
    """Unique ID used to link the markup of a widget instance with its JS module."""
    return str(uuid.uuid4())


def fuw_multipart_threshold() -> int:
    """Size from which the widget uploads a file in parts, 0 if it must not.

    Multipart uploads need the `MULTIPART` capability of the upload storage. A
    storage that is not configured gets 0 too: the upload fails anyway, but
    with an error of the upload, not of the page.
    """
    threshold = config.multipart_threshold()
    if threshold <= 0:
        return 0

    try:
        storage = shared.get_storage(config.storage())
    except shared.exc.UnknownStorageError:
        return 0

    return threshold if storage.supports(shared.Capability.MULTIPART) else 0


def fuw_form_attrs(attrs: Mapping[str, Any] | None) -> dict[str, Any]:
    """Validate and normalize `form_attrs` of the schema field.

    * values of the known `data-module-*` options are normalized. It matters:
      YAML `false` is rendered by Jinja as `False`, which jQuery doesn't
      convert into a boolean, so the option would be truthy in JS;
    * invalid values are dropped(the JS default applies) and logged;
    * unknown `data-module-*` options are kept, but logged with a hint, so a
      typo like `data-module-max-file` doesn't stay unnoticed;
    * options that the template sets itself are dropped.

    Other attributes(`class`, `data-*`) are passed through untouched.
    """
    result: dict[str, Any] = {}

    for key, value in (attrs or {}).items():
        if key in RESERVED_ATTRS:
            log.warning("files_upload_widget: form_attrs %r is managed by the widget and ignored", key)
            continue

        if key in OPTIONS:
            try:
                result[key] = OPTIONS[key](value)
            except ValueError as err:
                log.warning("files_upload_widget: invalid form_attrs %r, using the default: %s", key, err)
            continue

        if key.startswith(PREFIX):
            # compare the names without the shared prefix, or it dominates the score
            names = {name.removeprefix(PREFIX): name for name in OPTIONS}
            hint = [names[match] for match in difflib.get_close_matches(key.removeprefix(PREFIX), names, n=1)]
            log.warning(
                "files_upload_widget: unknown form_attrs %r%s",
                key,
                f", did you mean {hint[0]!r}?" if hint else "",
            )

        result[key] = value

    return result


def fuw_split_ids(value: Any) -> list[str]:
    """Split the value of the field into the list of unique file IDs, keeping the order."""
    ids = [part.strip() for part in str(value or "").split(",")]

    return list(dict.fromkeys(file_id for file_id in ids if file_id))


# Same mapping as `iconForContentType` of assets/ts/utils.ts. The first match wins.
ICONS: tuple[tuple[str, str], ...] = (
    ("image", "fa-file-image"),
    ("audio", "fa-file-audio"),
    ("video", "fa-file-video"),
    ("text", "fa-file-alt"),
    ("application/pdf", "fa-file-pdf"),
    ("application/vnd.ms-excel", "fa-file-excel"),
    ("application/vnd.openxmlformats-officedocument.spreadsheetml", "fa-file-excel"),
    ("application/zip", "fa-file-archive"),
    ("application/gzip", "fa-file-archive"),
    ("application/x-tar", "fa-file-archive"),
    ("application/vnd.ms-powerpoint", "fa-file-powerpoint"),
    ("application/vnd.openxmlformats-officedocument.presentationml", "fa-file-powerpoint"),
    ("application/msword", "fa-file-word"),
    ("application/vnd.openxmlformats-officedocument", "fa-file-word"),
)


def _icon(content_type: str) -> str:
    return "fa " + next((icon for prefix, icon in ICONS if content_type.startswith(prefix)), "fa-file")


def fuw_describe_file(file: Any, link: Mapping[str, Any] | None, download_url: str) -> dict[str, Any]:
    """Everything that is needed to show a file, as a plain dict.

    Args:
        file: file object(`id`, `name`, `size`, `content_type`).
        link: result of `h.files_link_details()`: a link that is available for
            everyone(public storage, URL). Not every storage can create it.
        download_url: the download route of the file, a fallback for `link`.
    """
    name = file.name or file.id
    content_type = file.content_type or ""
    parsed = urlparse(name)
    # a file that is imported by URL is named after the URL
    is_remote = parsed.scheme in {"http", "https"} and bool(parsed.netloc)
    extension = PurePosixPath(parsed.path if is_remote else name).suffix.lstrip(".")

    return {
        "id": file.id,
        "name": name,
        "size": file.size or 0,
        "content_type": content_type,
        "extension": extension[:6].upper(),
        "href": (link or {}).get("href") or download_url,
        "is_image": content_type.startswith("image/"),
        "is_remote": is_remote,
        "host": parsed.netloc if is_remote else "",
        "icon": "fa fa-link" if is_remote and not content_type.startswith("image/") else _icon(content_type),
    }


def fuw_file_details(file_id: str) -> dict[str, Any] | None:
    """Details of the file for the display snippet, `None` if there is no such file.

    Never raises: this is called while a dataset page is rendered, so a file
    whose storage is not configured anymore must not break the page.
    """
    file = tk.h.files_get_file(file_id)
    if not file:
        return None

    try:
        link = tk.h.files_link_details(file_id)
    except shared.exc.UnknownStorageError:
        log.warning("file_upload_widget: storage %r of the file %s is not configured", file.storage, file_id)
        link = None

    if tk.check_ckan_version("2.12"):
        download_url = tk.url_for("file.download", id=file_id)
    else:
        download_url = tk.url_for("files.dispatch_download", file_id=file_id)

    return fuw_describe_file(file, link, download_url)
