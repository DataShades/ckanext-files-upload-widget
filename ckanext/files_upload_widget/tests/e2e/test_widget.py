"""Browser tests of the widget: only what needs a real browser, a real DOM and the real JavaScript.

They need a running CKAN, so they are skipped by default. Run them explicitly:

    ckan -c test.ini run          # in one terminal
    pytest -m e2e                 # in another one
"""

from __future__ import annotations

import re
from typing import Any

import pytest
from playwright.sync_api import Locator, Page, expect

pytestmark = pytest.mark.e2e

# 1x1 images are enough: the widget checks the type, not the content
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082",
)


def widget(page: Page, label: str) -> Locator:
    """The widget of the field with the given label."""
    return page.locator(".file-upload-widget", has=page.get_by_text(label, exact=True))


def select(field: Locator, *files: tuple[str, str, bytes]):
    """Open the modal of the widget and pick files, as the user does with the file dialog."""
    field.locator(".fuw-upload-btn").click()
    field.locator("input[type=file]").set_input_files(
        [{"name": name, "mimeType": mime, "buffer": data} for name, mime, data in files],
    )


@pytest.mark.usefixtures("with_plugins", "clean_db")
class TestWidget:
    @pytest.fixture(autouse=True)
    def _open_the_form(self, page: Page, login: Any, sysadmin: dict[str, Any]):
        """Log in and open the form of a new dataset."""
        login(sysadmin)
        page.goto("/dataset/new")

    def test_upload_a_file(self, page: Page):
        """Verify a selected file is uploaded and its ID lands in the field value."""
        field = widget(page, "Attachments")

        select(field, ("report.csv", "text/csv", b"a,b\n1,2"))
        selected = field.locator(".fuw-selected-file")
        expect(selected).to_have_count(1)
        selected.locator(".file-tile--file-upload").click()

        expect(selected).to_have_attribute("fuw-file-uploaded", "true")
        expect(field.locator(".fuw-value-input")).not_to_have_value("")
        expect(field.locator(".fuw-uploaded-files-counter")).to_have_text("1")

    def test_file_of_a_wrong_type_is_rejected(self, page: Page):
        """Verify a file that does not match `accept` is rejected, even though the browser dialog was bypassed."""
        field = widget(page, "Cover image")

        select(field, ("notes.txt", "text/plain", b"not an image"))

        expect(page.locator(".toast-body").first).to_contain_text("This type of file is not allowed.")
        expect(field.locator(".fuw-selected-file")).to_have_count(0)

    def test_file_limit_is_enforced(self, page: Page):
        """Verify two files cannot be selected for a field that takes one."""
        field = widget(page, "Cover image")

        select(field, ("one.png", "image/png", PNG), ("two.png", "image/png", PNG))

        expect(page.locator(".toast-body").first).to_contain_text("limit")
        expect(field.locator(".fuw-selected-file")).to_have_count(0)

    def test_unsaved_file_blocks_the_submit(self, page: Page):
        """Verify a selected file that was never uploaded is not silently lost on save."""
        field = widget(page, "Attachments")
        select(field, ("report.csv", "text/csv", b"a,b\n1,2"))
        expect(field.locator(".fuw-selected-file")).to_have_count(1)

        page.locator("form button[name=save]").first.click()

        expect(page.locator(".toast-body").first).to_contain_text("Upload or remove the selected files")
        expect(page).to_have_url(re.compile(r"/dataset/new"))

    def test_import_by_url_does_not_submit_the_form(self, page: Page):
        """Verify Enter in the URL field imports the URL instead of submitting the whole dataset form."""
        field = widget(page, "Attachments")
        field.locator(".fuw-upload-btn").click()
        field.locator(".btn-url-input").click()

        url = field.locator(".fuw-url-input input")
        url.fill("https://example.com/table.csv")
        url.press("Enter")

        expect(field.locator(".fuw-selected-file")).to_have_count(1)
        expect(page).to_have_url(re.compile(r"/dataset/new"))

    def test_pick_a_file_from_the_gallery(self, page: Page, file_factory: Any):
        """Verify an earlier uploaded file can be picked from the media gallery."""
        file = file_factory(name="earlier.csv", upload=b"a,b")
        page.reload()
        field = widget(page, "Attachments")

        field.locator(".fuw-upload-btn").click()
        field.locator(".btn-media-input").click()
        item = field.locator("li.files--file-item", has_text="earlier.csv")
        item.locator("input").check()
        field.locator(".fuw-media-select-btn").click()

        expect(field.locator(".fuw-selected-file")).to_have_count(1)
        expect(field.locator(".fuw-value-input")).to_have_value(file["id"])
