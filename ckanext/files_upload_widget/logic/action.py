from __future__ import annotations

from typing import Any

import ckan.plugins.toolkit as tk
from ckan import types

from ckanext.files_upload_widget import config

from . import schema


def _create(context: types.Context, data_dict: dict[str, Any], storage: str) -> dict[str, Any]:
    """Create a file in the storage that is chosen by the widget, never by the client."""
    return tk.get_action("files_file_create")(
        tk.fresh_context(context),
        {**data_dict, "storage": storage},
    )


@tk.validate_action_data(schema.file_create)
def file_widget_file_create(context: types.Context, data_dict: dict[str, Any]) -> dict[str, Any]:
    """Upload a file from the user's device into the configured storage.

    :param upload: the file
    :type upload: file-like
    :param name: name of the file. Taken from the upload when missing
    :type name: str, optional

    :returns: the created file
    :rtype: dict
    """
    tk.check_access("file_widget_file_create", context, data_dict)

    return _create(context, data_dict, config.storage())


@tk.validate_action_data(schema.file_create)
def file_widget_link_create(context: types.Context, data_dict: dict[str, Any]) -> dict[str, Any]:
    """Register a remote URL as a file of the configured link storage.

    :param upload: the URL as a file content
    :type upload: file-like
    :param name: name of the file. Taken from the upload when missing
    :type name: str, optional

    :returns: the created file
    :rtype: dict
    """
    tk.check_access("file_widget_link_create", context, data_dict)

    return _create(context, data_dict, config.link_storage())
