# Demo

The screenshots in the README are taken by `scenario.py`, recorded with
[ckan-demo](../../ckan-demo/). Each recording saves them into
`docs/screenshots/`, so commit them after a UI change.

## Portal

A CKAN with the widget and its demo schema (see "Try it" in the main README):

```ini
ckan.plugins = ... scheming_datasets files files_upload_widget
scheming.dataset_schemas = ckanext.files_upload_widget:examples/demo_dataset.yaml
```

Seeding with the portal's `ckan.ini` puts the gallery files into the
widget's storage (`ckanext.files_upload_widget.storage`). Through the API it
can't read the config and uses `SEED_STORAGE` from `scenario.py`
(`default`). The import by URL takes `REMOTE_URL`; the portal should be
able to reach it.

The scenario creates a `fuw-demo-editor` user, a `fuw-demo-parks`
organization and a `fuw-demo-visitor-survey` dataset. Each take deletes all
files of `fuw-demo-editor` and uploads the gallery files again.

A URL can be imported only once: ckanext-files can't delete a link, so the
next take finds it is already there. Seeding with `ckan.ini` deletes the
links of the previous take; seeding through the API can't, so record the
URL import with `ckan.ini`, or change `REMOTE_URL` between takes.

## Record

```sh
pip install -e ../ckan-demo && playwright install chromium   # and ffmpeg
export CKAN_INI=/path/to/ckan.ini   # or pass --ckan-ini
ckan-demo record demo/scenario.py
```

As with the `ckan` command, the portal's config comes from `$CKAN_INI` or
`--ckan-ini`. It seeds inside CKAN, so CKAN and the
extension must be installed where ckan-demo runs. To seed through the API
instead, e.g. on a remote portal:

```sh
export CKAN_DEMO_API_TOKEN=...   # a sysadmin's API token
ckan-demo record demo/scenario.py --portal https://ckan.example.com
```

The video goes to `demo/output/` (`--gif` adds a GIF), the screenshots to
`docs/screenshots/` too. Useful options: `--headed` to watch,
`--speed 1.3` for a shorter GIF, `--scenes 01-upload` for one scene,
`--reset` to rebuild the dataset. The portal URL defaults to
`http://127.0.0.1:5000`; pass `--portal` for another one.
