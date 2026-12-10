from __future__ import annotations

from typing import Any

import ckan.plugins.toolkit as tk
from ckan import authz, types

from ckanext.files_upload_widget import config


def _can_create_files(context: types.Context, data_dict: dict[str, Any], storage: str) -> types.AuthResult:
    """The permission is the one of ckanext-files for the storage that the widget uses."""
    return authz.is_authorized(
        "files_file_create",
        tk.fresh_context(context),
        {**data_dict, "storage": storage},
    )


@tk.auth_allow_anonymous_access
def file_widget_file_create(context: types.Context, data_dict: dict[str, Any]) -> types.AuthResult:
    """Allow what ckanext-files allows for the upload storage. Anonymous access is decided there too."""
    return _can_create_files(context, data_dict, config.storage())


@tk.auth_allow_anonymous_access
def file_widget_multipart_start(context: types.Context, data_dict: dict[str, Any]) -> types.AuthResult:
    """A multipart upload is an upload into the same storage: the same permission."""
    return _can_create_files(context, data_dict, config.storage())


@tk.auth_allow_anonymous_access
def file_widget_link_create(context: types.Context, data_dict: dict[str, Any]) -> types.AuthResult:
    """Allow what ckanext-files allows for the link storage. Anonymous access is decided there too."""
    return _can_create_files(context, data_dict, config.link_storage())
