from __future__ import annotations

import factory
from pytest_factoryboy import register

from ckan.tests import factories

from ckanext.files import shared


@register(_name="file")
class FileFactory(factories.CKANFactory):
    """A file in the default storage, created the same way on every supported CKAN."""

    class Meta:  # pyright: ignore[reportIncompatibleVariableOverride]
        model = shared.File
        action = "files_file_create"

    name = factory.LazyFunction(factories.fake.unique.file_name)
    upload = factory.Faker("binary", length=100)
