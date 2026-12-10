from __future__ import annotations

import ckan.plugins.toolkit as tk
from ckan import types


@tk.validator_args
def file_create(
    not_missing: types.Validator,
    ignore_empty: types.Validator,
    unicode_safe: types.Validator,
    ignore: types.Validator,
) -> types.Schema:
    """What the widget is allowed to send: the file and, optionally, its name.

    The storage is not here on purpose: the widget chooses it. Everything else
    is dropped, so the client cannot pass anything else to `files_file_create`.
    """
    return {
        "upload": [not_missing],
        "name": [ignore_empty, unicode_safe],
        "__extras": [ignore],
    }


@tk.validator_args
def multipart_start(
    not_empty: types.Validator,
    ignore_missing: types.Validator,
    int_validator: types.Validator,
    unicode_safe: types.Validator,
    ignore: types.Validator,
) -> types.Schema:
    """What the widget sends to start a multipart upload. The storage is chosen by the widget."""
    return {
        "name": [not_empty, unicode_safe],
        "size": [not_empty, int_validator],
        "content_type": [not_empty, unicode_safe],
        "hash": [ignore_missing, unicode_safe],
        "sample": [ignore_missing],
        "__extras": [ignore],
    }
