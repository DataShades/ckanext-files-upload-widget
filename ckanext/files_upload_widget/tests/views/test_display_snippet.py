from __future__ import annotations

from typing import Any

import pytest
import requests
from bs4 import BeautifulSoup

import ckan.plugins.toolkit as tk

TEMPLATE = "scheming/display_snippets/files_upload_widget.html"
URL = "https://data.example.org/a/table.csv"
# the smallest valid PNG: content types are detected from the content, not from the name
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082",
)


def render(value: str | None, **field: Any) -> BeautifulSoup:
    """Render the display snippet for the field `attachments` with the given value."""
    html = tk.render(
        TEMPLATE,
        {"field": {"field_name": "attachments", **field}, "data": {"attachments": value}},
    )

    return BeautifulSoup(html, "html.parser")


@pytest.mark.usefixtures("with_plugins", "clean_db", "with_request_context")
class TestDisplaySnippet:
    @pytest.mark.parametrize("empty", ["", None, " , ,"])
    def test_nothing_is_rendered_without_files(self, empty: str | None):
        """Verify a field without files leaves no empty list on the page."""
        assert not render(empty).select(".fuw-files")

    def test_regular_file(self, file_factory: Any):
        """Verify a file is shown with its name as a link, the extension and the size."""
        file = file_factory(name="report.csv", upload=b"a,b\n1,2")

        (item,) = render(file["id"]).select(".fuw-files__item")

        link = item.select_one("a.fuw-files__name")
        assert link is not None
        assert link.text.strip() == "report.csv"
        assert link["href"].endswith(f"/download/{file['id']}")
        assert link["target"] == "_blank"
        assert "noopener" in link["rel"]
        meta = item.select_one(".fuw-files__meta")
        assert meta is not None
        assert "CSV" in meta.text

    def test_images_are_thumbnails_by_default(self, file_factory: Any):
        """Verify an image is shown as a thumbnail that links to the file."""
        file = file_factory(name="cat.png", upload=PNG)

        image = render(file["id"]).select_one(".fuw-files__preview img")

        assert image is not None
        assert image["src"].endswith(f"/download/{file['id']}")
        assert image["loading"] == "lazy"

    def test_thumbnails_can_be_disabled(self, file_factory: Any):
        """Verify `display_thumbnails: false` shows an icon instead of the image."""
        file = file_factory(name="cat.png", upload=PNG)

        soup = render(file["id"], display_thumbnails=False)

        assert not soup.select("img")
        assert soup.select_one(".fuw-files__preview i.fa-file-image") is not None

    def test_file_imported_by_url(self, file_factory: Any, monkeypatch: pytest.MonkeyPatch):
        """Verify an imported URL links to the URL itself and shows its host."""
        # the link storage sends a HEAD request to analyze the URL: keep the test off the network
        response = requests.Response()
        response.status_code = 200
        monkeypatch.setattr("requests.head", lambda *_a, **_kw: response)
        file = file_factory(storage="link", name=URL, upload=URL.encode())

        (item,) = render(file["id"]).select(".fuw-files__item")

        link = item.select_one("a.fuw-files__name")
        assert link is not None
        assert link["href"] == URL
        assert item.select_one(".fuw-files__preview i.fa-link") is not None
        meta = item.select_one(".fuw-files__meta")
        assert meta is not None
        assert "data.example.org" in meta.text

    def test_missing_file_is_marked_not_skipped(self, file_factory: Any):
        """Verify a reference to a removed file is shown as unavailable, so a broken link is noticed."""
        file = file_factory(name="report.csv")

        first, missing = render(f"{file['id']},gone").select(".fuw-files__item")

        assert "report.csv" in first.text
        assert "fuw-files__item--missing" in missing["class"]
        assert "File is not available" in missing.text
        assert missing["title"] == "gone"

    def test_order_is_kept_and_repeated_ids_are_shown_once(self, file_factory: Any):
        """Verify files are listed in the order of the field, each of them once."""
        first = file_factory(name="first.txt")
        second = file_factory(name="second.txt")

        items = render(f"{first['id']}, {second['id']} ,{first['id']},{second['id']}").select(".fuw-files__item")

        assert ["first.txt" in i.text for i in items] == [True, False]
        assert ["second.txt" in i.text for i in items] == [False, True]

    def test_file_name_is_escaped(self, file_factory: Any):
        """Verify a file name cannot inject markup into the page."""
        file = file_factory(name="<img src=x onerror=alert(1)>.txt")

        soup = render(file["id"])

        assert not soup.select("img")
        assert "<img src=x" in soup.select_one("a.fuw-files__name").text
