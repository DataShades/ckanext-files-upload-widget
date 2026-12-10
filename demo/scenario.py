"""What the widget can do: a video, and the screenshots of the README.

    CKAN_INI=/path/to/ckan.ini ckan-demo record demo/scenario.py

The portal must run the widget with the demo schema; see demo/README.md.
"""

from __future__ import annotations

import io
import shutil
import sys
from pathlib import Path
from typing import TYPE_CHECKING, Any

import ckanapi
from ckan_demo import Director, Scenario, Setup, User, exists
from playwright.sync_api import expect

sys.path.insert(0, str(Path(__file__).parent))
from files import BATCH, COVER, GALLERY, SampleFile

if TYPE_CHECKING:
    from playwright.sync_api import Locator

scenario = Scenario(
    "ckanext-files-upload-widget",
    users={"editor": User("fuw-demo-editor", fullname="Dana Ortiz")},
    # The widget is a form control: a smaller frame keeps it readable in the GIF
    size=(1280, 720),
)

ORG = {"name": "fuw-demo-parks", "title": "City Parks", "description": "Parks, trails and visitor services."}
DATASET = {
    "name": "fuw-demo-visitor-survey",
    "title": "Park visitor survey 2026",
    "notes": "Answers of the yearly park visitor survey, with sensor counts and photos.",
    "owner_org": ORG["name"],
}

# Remote file for the import by URL. The link storage may request it to learn its size.
REMOTE_URL = "https://raw.githubusercontent.com/datasets/population/main/data/population.csv"

# Storage of the gallery files when seeding through the API, which can't read the
# portal's config. Seeding with ckan.ini uses `ckanext.files_upload_widget.storage`.
SEED_STORAGE = "default"

# Screenshots for the README are copied here
SCREENSHOTS = Path(__file__).parent.parent / "docs" / "screenshots"

# Uploads go through a throttled connection, bytes per second: a local portal takes
# the files instantly, and the progress bars and the queue would not show.
UPLOAD_SPEED = 1_500_000


# ── Seeding ──────────────────────────────────────────────────────────────────


def _seed_storage(setup: Setup) -> str:
    """The widget's upload storage.

    Any storage would do, the gallery lists the user's files from all of them,
    but this one surely exists.
    """
    if setup.local:
        # inside CKAN only: the scenario loads where CKAN isn't installed
        from ckanext.files_upload_widget import config  # noqa: PLC0415

        return config.storage()
    return SEED_STORAGE


def _discard(setup: Setup, file: dict[str, Any], org_id: str) -> None:
    """Delete a file.

    A storage that can't remove files (links) refuses. Then, inside CKAN, the
    record is deleted: a link has no content to remove, and a URL can be
    imported again only when its record is gone. Through the API that's not
    possible, so the file goes to the demo organization, out of the gallery.
    """
    try:
        setup.ckan.action.files_file_delete(id=file["id"])
    except ckanapi.ValidationError:
        if setup.local:
            # inside CKAN only: the scenario loads where CKAN isn't installed
            from ckan import model  # noqa: PLC0415

            from ckanext.files import shared  # noqa: PLC0415

            if record := model.Session.get(shared.File, file["id"]):
                model.Session.delete(record)  # its owner goes with it
                model.Session.commit()
        elif file.get("owner_type") != "organization":
            setup.ckan.action.files_transfer_ownership(
                id=file["id"], owner_id=org_id, owner_type="organization", force=True
            )


def _upload(sample: SampleFile) -> io.BytesIO:
    data = io.BytesIO(sample.data)
    data.name = sample.name  # the file name of the multipart request
    return data


@scenario.setup
def seed(setup: Setup) -> None:
    """The organization, the dataset with empty widget fields, and the gallery files.

    Every take starts the same: the files of the demo user are removed and the
    gallery files are uploaded again. With --reset the dataset is rebuilt too.
    """
    ckan = setup.ckan
    editor = setup.users["editor"]

    if setup.reset and exists(ckan, "package_show", id=DATASET["name"]):
        ckan.action.dataset_purge(id=DATASET["name"])

    if not exists(ckan, "organization_show", id=ORG["name"]):
        ckan.action.organization_create(**ORG)
    ckan.action.organization_member_create(id=ORG["name"], username=editor["name"], role="editor")

    if exists(ckan, "package_show", id=DATASET["name"]):
        # published again, in case a take unpublished it
        ckan.action.package_patch(id=DATASET["name"], state="active", cover_image="", attachments="")
    else:
        ckan.action.package_create(**DATASET)

    # what the previous take uploaded, and the old gallery files
    org = ckan.action.organization_show(id=ORG["name"])
    for file in ckan.action.files_file_scan(owner_id=editor["id"], owner_type="user", rows=1000)["results"]:
        _discard(setup, file, org["id"])
    # links the API moved to the organization, gone once seeding runs inside CKAN
    for file in ckan.action.files_file_scan(owner_id=org["id"], owner_type="organization", rows=1000)["results"]:
        _discard(setup, file, org["id"])

    storage = _seed_storage(setup)
    for sample in GALLERY:
        file = ckan.action.files_file_create(name=sample.name, storage=storage, upload=_upload(sample))
        ckan.action.files_transfer_ownership(id=file["id"], owner_id=editor["id"], owner_type="user")


# ── Helpers ──────────────────────────────────────────────────────────────────


def widget(d: Director, label: str) -> Locator:
    """The widget of the field with the given label."""
    return d.page.locator(".file-upload-widget", has=d.page.get_by_text(label, exact=True))


def throttle_uploads(d: Director) -> None:
    """Slow down the uploads, as on a real connection (Chromium only)."""
    cdp = d.page.context.new_cdp_session(d.page)
    cdp.send("Network.enable")
    cdp.send(
        "Network.emulateNetworkConditions",
        {"offline": False, "latency": 20, "downloadThroughput": -1, "uploadThroughput": UPLOAD_SPEED},
    )


def browse(d: Director, field: Locator, *files: SampleFile) -> None:
    """Pick files in the file dialog. The dialog is the browser's own, so it's off camera."""
    with d.page.expect_file_chooser() as chooser:
        d.click(field.locator(".btn-file-input"))
    chooser.value.set_files([sample.payload() for sample in files])


def wait_uploaded(field: Locator, count: int) -> None:
    items = field.locator(".fuw-selected-file")
    expect(items).to_have_count(count)
    for i in range(count):
        expect(items.nth(i)).to_have_attribute("fuw-file-uploaded", "true", timeout=60_000)


def shot(d: Director, name: str, locator: Locator) -> None:
    """Save a screenshot of an element, without the overlay, for the README."""
    path = d.screenshot(name, locator)
    SCREENSHOTS.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, SCREENSHOTS / path.name)


def window(field: Locator) -> Locator:
    """The window of the widget's modal.

    The list of selected files when it's open (it's drawn over the others),
    otherwise the upload window.
    """
    selection = field.locator(".fuw-selected-files")
    return selection if selection.is_visible() else field.locator(".modal-content").first


def shot_fields(d: Director, table: Locator) -> None:
    """Screenshot the fields of the dataset page that have files: no empty ones."""
    style = d.page.add_style_tag(content="table tr:not(:has(.fuw-files)) { display: none !important; }")
    shot(d, "dataset", table)
    style.evaluate("el => el.remove()")


def save(d: Director) -> None:
    with d.navigates():
        # "Update Dataset". The edit form has an "Unpublish" button with the same
        # name before it, told apart by its value
        d.click(d.page.locator("form button[name=save]:not([value])"))


# ── Scenes ───────────────────────────────────────────────────────────────────


@scenario.scene("01-upload", user="editor", title="Upload from the device")
def upload(d: Director) -> None:
    """A single image goes up at once; a batch uploads with progress."""
    d.goto(f"/dataset/edit/{DATASET['name']}")
    d.card("ckanext-files-upload-widget", "Files in your dataset forms", "Upload, import, reuse and order.", hold=3)
    throttle_uploads(d)

    cover = widget(d, "Cover image")
    d.caption("A field for one image")
    d.click(cover.locator(".fuw-upload-btn"))
    browse(d, cover, COVER)
    d.caption("A single file is uploaded right away", position="top")
    wait_uploaded(cover, 1)
    # and the widget closes its modal by itself
    expect(cover.locator(".modal")).to_be_hidden(timeout=10_000)
    d.pause(1)

    attachments = widget(d, "Attachments")
    d.caption("Or select several files at once")
    d.click(attachments.locator(".fuw-upload-btn"))
    d.point(attachments.locator(".fuw-main-window__dropzone"))
    d.caption("Drop them, paste them or browse", hold="read")
    shot(d, "upload", window(attachments))
    browse(d, attachments, *BATCH)

    d.caption("Check the list, then upload", position="top")
    d.click(attachments.locator(".fuw-upload-all-btn"))
    d.caption("Three at a time, with progress. The rest wait their turn", position="top")
    expect(attachments.locator(".fuw-selected-file[fuw-file-uploading=true]").first).to_be_visible()
    d.pause(0.8)  # the bars are on their way
    shot(d, "progress", window(attachments))
    wait_uploaded(attachments, len(BATCH))
    d.pause(1.5)

    d.click(attachments.locator(".fuw-selected-files .btn-close"))
    d.caption("The button counts the files of the field")
    d.zoom(attachments.locator(".fuw-upload-btn"), hold=1.5, scale=2)
    save(d)
    d.caption(None, hold=0.5)


@scenario.scene("02-url-gallery", user="editor", title="Import by URL, reuse, reorder")
def url_and_gallery(d: Director) -> None:
    """Import a URL, pick an earlier file from the gallery, reorder, save."""
    d.goto(f"/dataset/edit/{DATASET['name']}")
    attachments = widget(d, "Attachments")
    expect(attachments.locator(".fuw-uploaded-files-counter")).to_have_text(str(len(BATCH)))

    d.click(attachments.locator(".fuw-upload-btn"))

    d.caption("Import a file by its URL", position="top")
    d.click(attachments.locator(".btn-url-input"))
    d.type(attachments.locator(".fuw-url-input input"), REMOTE_URL)
    d.press("Enter", badge=True)
    d.click(attachments.locator(".fuw-upload-all-btn"))
    wait_uploaded(attachments, len(BATCH) + 1)
    d.pause(1)

    d.click(attachments.locator(".fuw-close-selected-btn"))  # back to the start window
    d.caption("Or reuse a file you uploaded before", position="top")
    d.click(attachments.locator(".btn-media-input"))
    d.type(attachments.locator(".fuw-media-input--search"), "budget")
    item = attachments.locator("li.files--file-item", has_text="budget-2026.csv")
    d.click(item.locator("input"))
    shot(d, "gallery", window(attachments))
    d.click(attachments.locator(".fuw-media-select-btn"))

    items = attachments.locator(".fuw-selected-file")
    count = len(BATCH) + 2
    expect(items).to_have_count(count)
    # the file from the gallery, last in the list. By its name: positions change
    picked = items.filter(has_text="budget-2026.csv")
    expect(items.last).to_contain_text("budget-2026")
    handle = picked.locator(".fuw-selected-files--handle")

    d.caption("Drag the files into the order you want", position="top")
    d.point(handle)  # may scroll the list: measure the target after it
    target = items.nth(count - 3).bounding_box()
    assert target is not None
    d.page.mouse.down()
    # the upper half of the item two places up: the dragged one goes before it
    d.point({**target, "height": target["height"] / 2})
    d.pause(0.3)
    d.page.mouse.up()
    expect(items.nth(count - 3)).to_contain_text("budget-2026")
    d.pause(1)

    d.caption("Or with the keyboard: Home moves it to the top", position="top")
    handle.focus()
    d.press("Home", badge=True)
    expect(items.first).to_contain_text("budget-2026")
    d.pause(1.5)
    shot(d, "selected", window(attachments))

    d.click(attachments.locator(".fuw-selected-files .btn-close"))
    d.caption("Save, and the files show on the dataset page")
    save(d)

    row = d.page.locator("tr", has=d.page.get_by_text("Attachments", exact=True))
    shot_fields(d, d.page.locator("table", has=row))
    d.spotlight(row, hold=3)
    d.caption(None, hold=0.3)
    d.card("ckanext-files-upload-widget", "pip install ckanext-files-upload-widget", hold=3)
