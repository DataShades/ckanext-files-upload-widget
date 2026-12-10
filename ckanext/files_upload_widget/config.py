from __future__ import annotations

import ckan.plugins.toolkit as tk

CONFIG_STORAGE = "ckanext.files_upload_widget.storage"
CONFIG_LINK_STORAGE = "ckanext.files_upload_widget.link_storage"
CONFIG_MULTIPART_THRESHOLD = "ckanext.files_upload_widget.multipart_threshold"


def storage() -> str:
    """Name of the storage used for files uploaded from the user's device."""
    return tk.config[CONFIG_STORAGE]


def link_storage() -> str:
    """Name of the storage used for files imported by URL."""
    return tk.config[CONFIG_LINK_STORAGE]


def multipart_threshold() -> int:
    """Size in bytes from which files are uploaded in parts. 0 turns it off."""
    return tk.config[CONFIG_MULTIPART_THRESHOLD]
