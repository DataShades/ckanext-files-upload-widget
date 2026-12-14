from __future__ import annotations

from typing import Any

import pytest

import ckan.plugins.toolkit as tk
from ckan import model
from ckan.tests import factories, helpers

from ckanext.files import shared

from ckanext.files_upload_widget.logic.validators import fuw_max_size


def validate(value: Any, limit: Any = 100) -> Any:
    return fuw_max_size({"form_attrs": {"data-module-max-size": limit}}, {})(value)


@pytest.mark.usefixtures("with_plugins", "clean_db", "clean_redis")
class TestMaxSize:
    def test_files_within_the_limit(self, file_factory: Any):
        """Verify files up to the limit, including exactly the limit, are accepted."""
        value = ",".join([file_factory(upload=b"x" * 10)["id"], file_factory(upload=b"x" * 100)["id"]])

        assert validate(value) == value

    def test_any_big_file_is_rejected(self, file_factory: Any):
        """Verify every file of the list is checked, and the error names the big one."""
        small = file_factory(upload=b"x")
        big = file_factory(upload=b"x" * 101, name="big.txt")

        with pytest.raises(tk.Invalid, match=r"big\.txt is too large"):
            validate(f"{small['id']},{big['id']}")

    @pytest.mark.parametrize("limit", [0, "many", -1])
    def test_no_limit(self, limit: Any, file_factory: Any):
        """Verify zero or an invalid limit means no limit, as in the browser."""
        file_id = file_factory(upload=b"x" * 101)["id"]

        assert validate(file_id, limit) == file_id

    @pytest.mark.parametrize("value", ["", None, "not-a-file"])
    def test_nothing_to_check(self, value: Any):
        """Verify an empty value and unknown IDs are left alone."""
        assert validate(value) == value

    @pytest.mark.parametrize("limit", [100, 0])
    def test_incomplete_upload_is_rejected(self, limit: Any, file_factory: Any):
        """Verify a multipart upload that was never completed is refused, with or without a limit."""
        file = file_factory(upload=b"x", name="half.bin")
        obj = model.Session.get(shared.File, file["id"])
        assert obj
        obj.storage_data = {"multipart": True, "uploaded": 0, "parts": {}}
        model.Session.commit()

        with pytest.raises(tk.Invalid, match=r"half\.bin is not uploaded completely"):
            validate(file["id"], limit)

    def test_dataset_cannot_be_saved(self, file_factory: Any):
        """Verify the validator is registered and works through the demo schema."""
        big = file_factory(upload=b"x" * (2097152 + 1))

        with pytest.raises(tk.ValidationError) as err:
            helpers.call_action("package_create", name="too-big", cover_image=big["id"])

        assert "is too large" in err.value.error_dict["cover_image"][0]

    def test_dataset_is_saved(self, file_factory: Any):
        """Verify a file within the limit is stored in the field."""
        small = file_factory(upload=b"x" * 10)

        dataset = factories.Dataset(cover_image=small["id"])

        assert dataset["cover_image"] == small["id"]
