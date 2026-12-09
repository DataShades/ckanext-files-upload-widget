"""The demo schema is documentation that can be executed, so keep it valid.

Pure Python: no CKAN is needed.
"""

from __future__ import annotations

import logging
from pathlib import Path

import pytest
import yaml

from ckanext.files_upload_widget import helpers

PACKAGE = Path(__file__).resolve().parents[1]
SNIPPET = "files_upload_widget.html"


@pytest.fixture(scope="module")
def schema():
    return yaml.safe_load((PACKAGE / "examples" / "demo_dataset.yaml").read_text())


@pytest.fixture(scope="module")
def widget_fields(schema):
    return [f for f in schema["dataset_fields"] if f.get("form_snippet") == SNIPPET]


def test_schema_has_the_scheming_basics(schema):
    assert schema["scheming_version"] == 2
    assert schema["dataset_type"] == "dataset"
    assert {"title", "name"} <= {f["field_name"] for f in schema["dataset_fields"]}


def test_widget_fields_cover_the_main_options(widget_fields):
    names = {f["field_name"] for f in widget_fields}

    assert len(widget_fields) >= 3
    assert any(f.get("accept") for f in widget_fields), "needs a field with `accept`"
    assert any(not f.get("form_attrs") for f in widget_fields), "needs a field with defaults"
    assert len(names) == len(widget_fields), "field names must be unique"


def test_widget_fields_use_existing_snippets_and_valid_options(widget_fields, caplog):
    templates = PACKAGE / "templates" / "scheming"

    with caplog.at_level(logging.WARNING):
        for field in widget_fields:
            assert (templates / "form_snippets" / field["form_snippet"]).exists()
            assert (templates / "display_snippets" / field["display_snippet"]).exists()

            raw = field.get("form_attrs", {})
            # nothing is dropped and nothing is unknown: every option is understood by the widget
            assert set(helpers.fuw_form_attrs(raw)) == set(raw)

    assert not caplog.records, caplog.text


def test_example_is_shipped_in_the_package():
    manifest = (PACKAGE.parents[1] / "MANIFEST.in").read_text()

    assert "*.yaml" in manifest
