from __future__ import annotations

import pytest

import ckan.plugins.toolkit as tk
from ckan import types
from ckan.tests.helpers import call_action

from ckanext.files_upload_widget import config

URL = "https://example.com/data/table.csv"


@pytest.mark.usefixtures("with_plugins", "clean_db")
class TestFileWidgetFileCreate:
    """Files uploaded from the user's device."""

    def test_file_is_stored_in_the_upload_storage(self):
        """Verify a file uploaded through the widget lands in the configured upload storage."""
        result = call_action("file_widget_file_create", name="report.csv", upload=b"a,b\n1,2")

        assert result["storage"] == "default"
        assert result["name"] == "report.csv"
        assert result["size"] == 7

    def test_client_cannot_choose_the_storage(self):
        """Verify the storage sent by the client is ignored: the widget decides where files go."""
        result = call_action("file_widget_file_create", name="a.txt", upload=b"x", storage="link")

        assert result["storage"] == "default"

    def test_storage_is_taken_from_the_config(
        self,
        ckan_config: types.FixtureCkanConfig,
        monkeypatch: pytest.MonkeyPatch,
    ):
        """Verify the upload storage follows the `ckanext.files_upload_widget.storage` option."""
        monkeypatch.setitem(ckan_config, config.CONFIG_STORAGE, "link")

        result = call_action("file_widget_file_create", name=URL, upload=URL.encode())

        assert result["storage"] == "link"

    def test_upload_is_required(self):
        """Verify a request without the file is rejected with an error for the `upload` field."""
        with pytest.raises(tk.ValidationError) as error:
            call_action("file_widget_file_create", name="a.txt")

        assert "upload" in error.value.error_dict


@pytest.mark.usefixtures("with_plugins", "clean_db")
class TestFileWidgetLinkCreate:
    """Files imported by URL."""

    def test_url_is_stored_in_the_link_storage(self):
        """Verify an imported URL becomes a file of the link storage, named after the URL."""
        result = call_action("file_widget_link_create", name=URL, upload=URL.encode())

        assert result["storage"] == "link"
        assert result["name"] == URL

    def test_client_cannot_choose_the_storage(self):
        """Verify the storage sent by the client is ignored for URLs too."""
        result = call_action("file_widget_link_create", name=URL, upload=URL.encode(), storage="default")

        assert result["storage"] == "link"

    def test_storage_is_taken_from_the_config(
        self,
        ckan_config: types.FixtureCkanConfig,
        monkeypatch: pytest.MonkeyPatch,
    ):
        """Verify the link storage follows the `ckanext.files_upload_widget.link_storage` option."""
        monkeypatch.setitem(ckan_config, config.CONFIG_LINK_STORAGE, "default")

        result = call_action("file_widget_link_create", name="a.txt", upload=b"content")

        assert result["storage"] == "default"
