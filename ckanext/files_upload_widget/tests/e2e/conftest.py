from __future__ import annotations

from typing import TYPE_CHECKING, Any

import pytest

if TYPE_CHECKING:
    from playwright.sync_api import Page

    from ckan import types


@pytest.fixture
def browser_context_args(browser_context_args: dict[str, Any], ckan_config: types.FixtureCkanConfig):
    """Make playwright resolve relative URLs against the site of CKAN."""
    browser_context_args["base_url"] = ckan_config["ckan.site_url"]
    return browser_context_args


@pytest.fixture
def login(api_token_factory: Any, page: Page):
    """Provide a function that logs a user in by sending an API token with every request of the page."""

    def authenticator(user: str | dict[str, Any], _page: Page | None = None):
        _page = _page or page

        if isinstance(user, dict):
            user = user["name"]

        token = api_token_factory(user=user)["token"] if user else ""
        _page.set_extra_http_headers({"Authorization": token})

    return authenticator
