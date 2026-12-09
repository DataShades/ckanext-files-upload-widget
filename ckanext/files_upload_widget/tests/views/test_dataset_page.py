from __future__ import annotations

from typing import Any

import pytest
from bs4 import BeautifulSoup

from ckan import types


@pytest.mark.usefixtures("with_plugins", "clean_db")
class TestDatasetPage:
    """The saved files on the page of a dataset whose schema has widget fields."""

    def test_saved_files_are_listed(self, app: types.FixtureApp, package_factory: Any, file_factory: Any):
        """Verify the files of the field are listed with their names on the page of the dataset."""
        first = file_factory(name="first.csv")
        second = file_factory(name="second.csv")
        dataset = package_factory(attachments=f"{first['id']},{second['id']}")

        response = app.get(f"/dataset/{dataset['name']}")

        soup = BeautifulSoup(response.body, "html.parser")
        names = [a.text.strip() for a in soup.select(".fuw-files a.fuw-files__name")]
        assert names == ["first.csv", "second.csv"]

    def test_dataset_without_files_has_no_empty_list(self, app: types.FixtureApp, package_factory: Any):
        """Verify a dataset whose widget fields are empty shows no file list."""
        dataset = package_factory()

        response = app.get(f"/dataset/{dataset['name']}")

        assert not BeautifulSoup(response.body, "html.parser").select(".fuw-files")

    def test_form_shows_the_saved_files_to_edit(
        self,
        app: types.FixtureApp,
        sysadmin: dict[str, Any],
        package_factory: Any,
        file_factory: Any,
    ):
        """Verify the edit form of the dataset renders the widget with the saved value."""
        file = file_factory(name="saved.csv")
        dataset = package_factory(attachments=file["id"])
        app.set_session_user(sysadmin["name"])

        response = app.get(f"/dataset/edit/{dataset['name']}")

        soup = BeautifulSoup(response.body, "html.parser")
        field = soup.select_one("input.fuw-value-input[name=attachments]")
        assert field is not None
        assert field["value"] == file["id"]
