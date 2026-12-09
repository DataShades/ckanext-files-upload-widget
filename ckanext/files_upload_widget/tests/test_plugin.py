from __future__ import annotations

import pytest

import ckan.plugins as p
from ckan import types

from ckanext.files_upload_widget import config


@pytest.mark.usefixtures("with_plugins")
class TestPlugin:
    def test_plugin_is_loaded(self):
        """Verify the plugin can be enabled together with ckanext-files."""
        assert p.plugin_loaded("files_upload_widget")


@pytest.mark.usefixtures("with_plugins")
class TestConfig:
    def test_defaults(self):
        """Verify files go to the storage `default` and URLs to the storage `link` unless configured."""
        assert config.storage() == "default"
        assert config.link_storage() == "link"

    def test_override(self, ckan_config: types.FixtureCkanConfig, monkeypatch: pytest.MonkeyPatch):
        """Verify both storages can be changed in the config."""
        monkeypatch.setitem(ckan_config, config.CONFIG_STORAGE, "uploads")
        monkeypatch.setitem(ckan_config, config.CONFIG_LINK_STORAGE, "remote")

        assert config.storage() == "uploads"
        assert config.link_storage() == "remote"
