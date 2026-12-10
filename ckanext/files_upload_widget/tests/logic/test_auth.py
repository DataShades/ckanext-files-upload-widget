from __future__ import annotations

from typing import Any

import pytest

import ckan.plugins.toolkit as tk
from ckan import types
from ckan.tests.helpers import call_auth

from ckanext.files import shared

WIDGET_ACTIONS = ["file_widget_file_create", "file_widget_multipart_start", "file_widget_link_create"]


@pytest.mark.usefixtures("with_plugins", "clean_db")
class TestWidgetAuth:
    """The widget actions are allowed exactly when ckanext-files allows the upload into their storage."""

    @pytest.mark.parametrize("action", WIDGET_ACTIONS)
    def test_authenticated_user_is_allowed(self, action: str, user: dict[str, Any]):
        """Verify a logged-in user can use the widget when authenticated uploads are enabled."""
        assert call_auth(action, {"user": user["name"]})

    @pytest.mark.parametrize("action", WIDGET_ACTIONS)
    def test_sysadmin_is_allowed(self, action: str, sysadmin: dict[str, Any]):
        """Verify a sysadmin can always use the widget."""
        assert call_auth(action, {"user": sysadmin["name"]})

    @pytest.mark.parametrize("action", WIDGET_ACTIONS)
    def test_anonymous_user_is_denied(self, action: str):
        """Verify an anonymous visitor cannot upload anything."""
        with pytest.raises(tk.NotAuthorized):
            call_auth(action, {"user": None})

    @pytest.mark.parametrize("action", WIDGET_ACTIONS)
    def test_denied_when_authenticated_uploads_are_off(
        self,
        action: str,
        user: dict[str, Any],
        ckan_config: types.FixtureCkanConfig,
        monkeypatch: pytest.MonkeyPatch,
    ):
        """Verify the widget follows ckanext-files: no authenticated uploads, no widget for regular users."""
        monkeypatch.setitem(ckan_config, shared.config.AUTHENTICATED_UPLOADS, False)

        with pytest.raises(tk.NotAuthorized):
            call_auth(action, {"user": user["name"]})

    @pytest.mark.parametrize("action", WIDGET_ACTIONS)
    def test_denied_when_the_storage_is_not_allowed_for_users(
        self,
        action: str,
        user: dict[str, Any],
        ckan_config: types.FixtureCkanConfig,
        monkeypatch: pytest.MonkeyPatch,
    ):
        """Verify the permission is checked for the storage of the widget, not for any storage."""
        monkeypatch.setitem(ckan_config, shared.config.AUTHENTICATED_STORAGES, ["another"])

        with pytest.raises(tk.NotAuthorized):
            call_auth(action, {"user": user["name"]})
