from __future__ import annotations

from typing import Any

import ckan.plugins.toolkit as tk
from ckan import model, types

from ckanext.files import shared
from ckanext.scheming.validation import scheming_validator

from ckanext.files_upload_widget.helpers import fuw_form_attrs, fuw_split_ids

MAX_SIZE = "data-module-max-size"


@scheming_validator
def fuw_max_size(field: dict[str, Any], schema: dict[str, Any]) -> types.Validator:
    """Reject files that are bigger than `data-module-max-size` of the field.

    The browser checks only the files picked from the device, and it can be
    bypassed. Here the size of every file of the value is checked, as recorded by
    its storage. IDs of files that don't exist are ignored.
    """
    attrs = fuw_form_attrs(field.get("form_attrs"))
    max_size = int(attrs.get(MAX_SIZE, 0))

    def validator(value: Any) -> Any:
        if not max_size:
            return value

        for file_id in fuw_split_ids(value):
            file = model.Session.get(shared.File, file_id)

            if file and file.size > max_size:
                raise tk.Invalid(
                    tk._("%(name)s is too large. The maximum size is %(size)s.")
                    % {"name": file.name, "size": tk.h.localised_filesize(max_size)}
                )

        return value

    return validator
