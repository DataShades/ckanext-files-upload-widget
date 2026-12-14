from __future__ import annotations

from typing import Any

import ckan.plugins.toolkit as tk
from ckan import model, types

from ckanext.files import shared
from ckanext.scheming.validation import scheming_validator

from ckanext.files_upload_widget.helpers import fuw_form_attrs, fuw_split_ids

MAX_SIZE = "data-module-max-size"


def _is_incomplete(file: shared.File) -> bool:
    """A multipart upload that was started but never completed is not a usable file."""
    return bool((file.storage_data or {}).get("multipart"))


@scheming_validator
def fuw_max_size(field: dict[str, Any], schema: dict[str, Any]) -> types.Validator:
    """Reject files bigger than `data-module-max-size`, and incomplete uploads.

    The browser checks only the files picked from the device, and it can be
    bypassed. Here the size of every file of the value is checked, as recorded by
    its storage. A multipart upload that was started but never completed is
    refused even without a limit. IDs of files that don't exist are ignored.
    """
    attrs = fuw_form_attrs(field.get("form_attrs"))
    max_size = int(attrs.get(MAX_SIZE, 0))

    def validator(value: Any) -> Any:
        for file_id in fuw_split_ids(value):
            file = model.Session.get(shared.File, file_id)

            if not file:
                continue

            if _is_incomplete(file):
                raise tk.Invalid(tk._("%(name)s is not uploaded completely.") % {"name": file.name})

            if max_size and file.size > max_size:
                raise tk.Invalid(
                    tk._("%(name)s is too large. The maximum size is %(size)s.")
                    % {"name": file.name, "size": tk.h.localised_filesize(max_size)}
                )

        return value

    return validator
