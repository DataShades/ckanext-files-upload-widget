from __future__ import annotations

import logging
from types import SimpleNamespace
from typing import Any

import pytest

import ckan.plugins.toolkit as tk
from ckan import model, types

from ckanext.files import shared

from ckanext.files_upload_widget import config
from ckanext.files_upload_widget.helpers import (
    fuw_describe_file,
    fuw_form_attrs,
    fuw_generate_uuid,
    fuw_multipart_threshold,
    fuw_split_ids,
)


def make_file(
    name: str | None = "report.csv",
    content_type: str | None = "text/csv",
    size: int | None = 2048,
    id: str = "f1",
) -> SimpleNamespace:
    """What the helpers need to know about a file."""
    return SimpleNamespace(id=id, name=name, content_type=content_type, size=size)


class TestGenerateUuid:
    def test_uuid_is_unique(self):
        """Verify every widget instance gets its own ID."""
        assert fuw_generate_uuid() != fuw_generate_uuid()


class TestFormAttrs:
    @pytest.mark.parametrize("empty", [None, {}])
    def test_no_attrs(self, empty: Any):
        """Verify a field without `form_attrs` produces no attributes."""
        assert fuw_form_attrs(empty) == {}

    @pytest.mark.parametrize(
        ("value", "expected"),
        [
            (True, "true"),
            (False, "false"),
            ("False", "false"),
            ("TRUE", "true"),
            ("yes", "true"),
            (0, "false"),
            ("", "false"),
        ],
    )
    def test_booleans_are_normalized_for_jquery(self, value: Any, expected: str):
        """Verify booleans are lowercased: jQuery turns `false` into a boolean, but keeps `False` a truthy string."""
        assert fuw_form_attrs({"data-module-disable-media": value}) == {"data-module-disable-media": expected}

    @pytest.mark.parametrize(("value", "expected"), [(5, "5"), ("5", "5"), (" 7 ", "7"), (0, "0")])
    def test_max_files(self, value: Any, expected: str):
        """Verify the file limit is accepted as a number or a numeric string."""
        assert fuw_form_attrs({"data-module-max-files": value}) == {"data-module-max-files": expected}

    @pytest.mark.parametrize(("value", "expected"), [(1048576, "1048576"), ("2048", "2048"), (0, "0")])
    def test_max_size(self, value: Any, expected: str):
        """Verify the size limit is accepted as a number of bytes."""
        assert fuw_form_attrs({"data-module-max-size": value}) == {"data-module-max-size": expected}

    @pytest.mark.parametrize("bad", [-1, "many", "", None, True, 1.5])
    def test_invalid_values_are_dropped_and_logged(self, bad: Any, caplog: pytest.LogCaptureFixture):
        """Verify an invalid value is dropped, so the JS default applies, and a warning is logged."""
        with caplog.at_level(logging.WARNING):
            assert fuw_form_attrs({"data-module-max-files": bad}) == {}

        assert "invalid form_attrs 'data-module-max-files'" in caplog.text

    def test_invalid_boolean_is_dropped(self, caplog: pytest.LogCaptureFixture):
        """Verify a value that is not a boolean is dropped and reported."""
        with caplog.at_level(logging.WARNING):
            assert fuw_form_attrs({"data-module-disable-url": "maybe"}) == {}

        assert "disable-url" in caplog.text

    def test_action_names(self, caplog: pytest.LogCaptureFixture):
        """Verify action names are trimmed and an empty name is dropped."""
        assert fuw_form_attrs({"data-module-upload-action": " my_action "}) == {
            "data-module-upload-action": "my_action",
        }

        with caplog.at_level(logging.WARNING):
            assert fuw_form_attrs({"data-module-upload-link-action": "  "}) == {}

    def test_typo_is_kept_but_reported_with_a_hint(self, caplog: pytest.LogCaptureFixture):
        """Verify a misspelled option is reported with a "did you mean" hint."""
        with caplog.at_level(logging.WARNING):
            result = fuw_form_attrs({"data-module-max-file": 3})

        assert result == {"data-module-max-file": 3}
        assert "did you mean 'data-module-max-files'" in caplog.text

    def test_unknown_option_without_similar_name(self, caplog: pytest.LogCaptureFixture):
        """Verify an unknown option without a close match is reported without a hint."""
        with caplog.at_level(logging.WARNING):
            fuw_form_attrs({"data-module-zzzzzzzzzz": 1})

        assert "unknown form_attrs 'data-module-zzzzzzzzzz'" in caplog.text
        assert "did you mean" not in caplog.text

    @pytest.mark.parametrize("value", [0, 3, "5"])
    def test_upload_concurrency(self, value: Any):
        """Verify the number of parallel uploads is a non-negative integer."""
        assert fuw_form_attrs({"data-module-upload-concurrency": value}) == {
            "data-module-upload-concurrency": str(value),
        }

    @pytest.mark.parametrize(
        "key",
        [
            "data-module",
            "data-module-instance-id",
            "data-module-file-download-path",
            "data-module-multipart-threshold",
        ],
    )
    def test_reserved_attrs_are_dropped(self, key: str, caplog: pytest.LogCaptureFixture):
        """Verify the attributes that the template sets itself cannot be overridden by a schema."""
        with caplog.at_level(logging.WARNING):
            assert fuw_form_attrs({key: "x"}) == {}

        assert "managed by the widget" in caplog.text

    def test_other_attrs_pass_through_untouched(self, caplog: pytest.LogCaptureFixture):
        """Verify attributes that do not belong to the widget are left alone and cause no warnings."""
        attrs = {"data-foo": "bar", "class": "extra", "id": "x"}

        with caplog.at_level(logging.WARNING):
            assert fuw_form_attrs(attrs) == attrs

        assert not caplog.records

    def test_input_is_not_mutated(self):
        """Verify the schema's own dict is not modified."""
        attrs = {"data-module-disable-url": False}
        fuw_form_attrs(attrs)

        assert attrs == {"data-module-disable-url": False}


@pytest.mark.usefixtures("with_plugins")
class TestMultipartThreshold:
    """Multipart uploads are used only when the upload storage can do them."""

    @pytest.fixture
    def multipart_storage(self, monkeypatch: pytest.MonkeyPatch):
        """Make every storage report the `MULTIPART` capability."""
        monkeypatch.setattr(
            shared,
            "get_storage",
            lambda name: SimpleNamespace(supports=lambda capability: capability == shared.Capability.MULTIPART),
        )

    @pytest.mark.usefixtures("multipart_storage")
    def test_storage_with_multipart(self):
        """Verify the configured threshold is used when the storage supports multipart uploads."""
        assert fuw_multipart_threshold() == 50 * 1024 * 1024

    @pytest.mark.usefixtures("multipart_storage")
    def test_threshold_is_configurable(self, ckan_config: types.FixtureCkanConfig, monkeypatch: pytest.MonkeyPatch):
        """Verify the threshold follows the config, and 0 turns multipart uploads off."""
        monkeypatch.setitem(ckan_config, config.CONFIG_MULTIPART_THRESHOLD, 1024)
        assert fuw_multipart_threshold() == 1024

        monkeypatch.setitem(ckan_config, config.CONFIG_MULTIPART_THRESHOLD, 0)
        assert fuw_multipart_threshold() == 0

    def test_storage_without_multipart(self):
        """Verify the test storage(Redis) gets 0: it cannot take a file in parts."""
        assert fuw_multipart_threshold() == 0

    def test_storage_that_is_not_configured(
        self, ckan_config: types.FixtureCkanConfig, monkeypatch: pytest.MonkeyPatch
    ):
        """Verify a missing storage doesn't break the form."""
        monkeypatch.setitem(ckan_config, config.CONFIG_STORAGE, "gone")

        assert fuw_multipart_threshold() == 0


class TestSplitIds:
    @pytest.mark.parametrize(
        ("value", "expected"),
        [
            ("a,b", ["a", "b"]),
            (" a , ,b,, a ", ["a", "b"]),
            ("", []),
            (None, []),
            ("one", ["one"]),
        ],
    )
    def test_split_ids(self, value: Any, expected: list[str]):
        """Verify the value is split into unique IDs: spaces and empty items are dropped, the order is kept."""
        assert fuw_split_ids(value) == expected


class TestDescribeFile:
    def test_regular_file(self):
        """Verify a regular file is described by name, type, size and the download route."""
        details = fuw_describe_file(make_file(), None, "/file/download/f1")

        assert details == {
            "id": "f1",
            "name": "report.csv",
            "size": 2048,
            "content_type": "text/csv",
            "extension": "CSV",
            "href": "/file/download/f1",
            "is_image": False,
            "is_remote": False,
            "host": "",
            "icon": "fa fa-file-alt",
        }

    def test_public_link_wins_over_the_download_route(self):
        """Verify a link that everybody can use is preferred to the download route."""
        details = fuw_describe_file(make_file(), {"href": "https://cdn/x.csv"}, "/file/download/f1")

        assert details["href"] == "https://cdn/x.csv"

    def test_link_without_href_falls_back_to_the_download_route(self):
        """Verify a link without an address is ignored."""
        assert fuw_describe_file(make_file(), {"href": None}, "/dl")["href"] == "/dl"

    def test_image_is_recognized(self):
        """Verify an image gets the image icon and can be shown as a thumbnail."""
        details = fuw_describe_file(make_file("cat.PNG", "image/png"), None, "/dl")

        assert (details["is_image"], details["icon"], details["extension"]) == (True, "fa fa-file-image", "PNG")

    @pytest.mark.parametrize(
        ("content_type", "icon"),
        [
            ("application/pdf", "fa fa-file-pdf"),
            ("application/zip", "fa fa-file-archive"),
            ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "fa fa-file-excel"),
            ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "fa fa-file-word"),
            ("application/octet-stream", "fa fa-file"),
            ("", "fa fa-file"),
            (None, "fa fa-file"),
        ],
    )
    def test_icons(self, content_type: str | None, icon: str):
        """Verify the icon follows the content type, and unknown or missing types get a generic one."""
        assert fuw_describe_file(make_file(content_type=content_type), None, "/dl")["icon"] == icon

    def test_file_imported_by_url(self):
        """Verify a URL import shows its host and link icon, with the extension taken from the path only."""
        file = make_file("https://data.example.org/path/table.csv?token=1#x", "text/plain", 0)
        details = fuw_describe_file(file, {"href": file.name}, "/dl")

        assert details["is_remote"] is True
        assert details["host"] == "data.example.org"
        assert details["extension"] == "CSV"
        assert details["icon"] == "fa fa-link"
        assert details["size"] == 0
        assert details["href"] == file.name

    def test_nameless_file_is_shown_by_id(self):
        """Verify a file without a name, size and type does not break the description."""
        details = fuw_describe_file(make_file(name="", size=None, content_type=None), None, "/dl")

        assert (details["name"], details["size"], details["extension"], details["is_image"]) == ("f1", 0, "", False)

    def test_long_extension_is_truncated(self):
        """Verify a very long extension does not stretch the layout."""
        assert fuw_describe_file(make_file("a.verylongextension"), None, "/dl")["extension"] == "VERYLO"


@pytest.mark.usefixtures("with_plugins", "clean_db")
class TestFileDetails:
    """The helper that the display snippet calls for every file of the field."""

    def test_helpers_are_registered(self):
        """Verify the helpers can be used from templates as `h.fuw_*`."""
        assert tk.h.fuw_split_ids("a, b") == ["a", "b"]
        assert tk.h.fuw_form_attrs({"data-module-disable-url": False}) == {"data-module-disable-url": "false"}
        assert tk.h.fuw_generate_uuid()

    def test_missing_file(self):
        """Verify a reference to a file that does not exist gives `None`, not an error."""
        assert tk.h.fuw_file_details("does-not-exist") is None

    def test_stored_file_is_described(self, file_factory: Any):
        """Verify a stored file is described and links to its download route."""
        file = file_factory(name="report.csv", upload=b"a,b\n1,2")

        details = tk.h.fuw_file_details(file["id"])

        assert details["name"] == "report.csv"
        assert details["extension"] == "CSV"
        assert details["size"] == 7
        assert details["href"].endswith(f"/download/{file['id']}")

    def test_file_of_a_storage_that_is_not_configured_anymore(
        self,
        file_factory: Any,
        caplog: pytest.LogCaptureFixture,
    ):
        """Verify a file whose storage was removed from the config is still listed instead of breaking the page."""
        file = file_factory.model()
        file.storage = "gone"
        model.Session.commit()

        with caplog.at_level(logging.WARNING):
            details = tk.h.fuw_file_details(file.id)

        assert details["name"] == file.name
        assert details["href"].endswith(f"/download/{file.id}")
        assert "'gone' of the file" in caplog.text
