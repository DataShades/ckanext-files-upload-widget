"""The JS tests run against the real markup of the form snippet.

`tests-js/fixtures/form-snippet.html` is what this test renders from the
template. The JS suite loads it instead of a hand-written copy, so a change of
the template that breaks the JS shows up in the JS tests. If the template
changes, this test fails until the fixture is regenerated:

    FUW_UPDATE_FIXTURES=1 pytest -k form_snippet
"""

from __future__ import annotations

import os
import re
from pathlib import Path

import pytest

import ckan.plugins.toolkit as tk

TEMPLATE = "scheming/form_snippets/files_upload_widget.html"
FIXTURE = Path(__file__).parents[4] / "tests-js" / "fixtures" / "form-snippet.html"

# the fixture is the same on every CKAN version: the parts that differ are replaced
WIDGET_ID = "__WIDGET_ID__"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
DOWNLOAD_PATH = re.compile(r'data-module-file-download-path="[^"]*"')


def render_snippet() -> str:
    """The form snippet of a plain widget field, normalized for the fixture."""
    html = tk.render(
        TEMPLATE,
        {
            "field": {"field_name": "attachments", "label": "Attachments"},
            "data": {},
            "errors": {},
        },
    )

    html = UUID.sub(WIDGET_ID, html)
    html = DOWNLOAD_PATH.sub('data-module-file-download-path="/file/download"', html)

    return "\n".join(line.rstrip() for line in html.splitlines() if line.strip()) + "\n"


@pytest.mark.usefixtures("with_plugins", "with_request_context")
def test_js_fixture_matches_the_template():
    """Verify the markup the JS tests use is the one the template renders."""
    html = render_snippet()

    if os.environ.get("FUW_UPDATE_FIXTURES"):
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(html)

    assert FIXTURE.exists(), f"{FIXTURE} is missing, create it with FUW_UPDATE_FIXTURES=1"
    assert FIXTURE.read_text() == html, (
        "The form snippet has changed, so the JS tests use outdated markup. "
        "Regenerate the fixture with `FUW_UPDATE_FIXTURES=1 pytest -k form_snippet` and run `npm test`."
    )
