"""Test application service behavior independently of MongoDB."""
from datetime import datetime, timezone
from unittest.mock import create_autospec, patch

import pytest

from app.repositories.applications import ApplicationRepository
from app.schemas.applications import ApplicationCreate, ApplicationPatch
from app.services.applications import ApplicationService


@pytest.fixture
def repository():
    """Provide an explicit async repository mock, never a production fallback."""
    return create_autospec(ApplicationRepository, instance=True, spec_set=True)


@pytest.mark.asyncio
async def test_list_presents_records_and_preserves_pagination(repository):
    repository.list.return_value = ([
        {"_id": "APP-1", "name": "Alpha", "name_key": "alpha"},
        {"_id": "APP-2", "name": "Beta", "name_key": "beta"},
    ], 7)

    page = await ApplicationService(repository).list(2, 3)

    assert page == {"items": [{"id": "APP-1", "name": "Alpha"},
                              {"id": "APP-2", "name": "Beta"}],
                    "total": 7, "limit": 2, "offset": 3}
    repository.list.assert_awaited_once_with(2, 3)


@pytest.mark.asyncio
async def test_get_found_converts_id_and_hides_internal_key(repository):
    repository.get.return_value = {"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "score": 70}

    result = await ApplicationService(repository).get("APP-1")

    assert result == {"id": "APP-1", "name": "Alpha", "score": 70}
    repository.get.assert_awaited_once_with("APP-1")


@pytest.mark.asyncio
async def test_get_missing_returns_none(repository):
    repository.get.return_value = None

    assert await ApplicationService(repository).get("missing") is None
    repository.get.assert_awaited_once_with("missing")


@pytest.mark.asyncio
async def test_create_sends_normalized_document_and_returns_public_record(repository):
    repository.create.side_effect = lambda document: document.copy()
    payload = ApplicationCreate(name="  Straße Gateway  ", owner="Dana", segment="Insurance", capability="Benefits")

    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(repository).create(payload)

    repository.create.assert_awaited_once()
    stored = repository.create.await_args.args[0]
    assert stored == {**payload.model_dump(), "_id": result["id"],
                      "name_key": "strasse gateway", "updated": "2025-02-03"}
    assert result["id"].startswith("APP-") and len(result["id"]) == 36
    assert result == {"id": stored["_id"], **payload.model_dump(), "updated": "2025-02-03"}
    clock.now.assert_called_once_with(timezone.utc)


@pytest.mark.asyncio
async def test_update_with_name_normalizes_key_and_returns_updated_state(repository):
    original = {"_id": "APP-1", "name": "Old", "name_key": "old", "owner": "Dana", "score": 50}
    stored = original.copy()

    async def apply_update(app_id, fields):
        assert app_id == "APP-1"
        stored.update(fields)
        return stored.copy()

    repository.update.side_effect = apply_update
    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(repository).update("APP-1", ApplicationPatch(name="  Straße  ", score=65))

    repository.update.assert_awaited_once_with("APP-1", {
        "name": "Straße", "name_key": "strasse", "score": 65, "updated": "2025-02-03"})
    assert stored == {**original, "name": "Straße", "name_key": "strasse", "score": 65, "updated": "2025-02-03"}
    assert result == {"id": "APP-1", "name": "Straße", "owner": "Dana", "score": 65, "updated": "2025-02-03"}


@pytest.mark.asyncio
async def test_update_without_name_preserves_name_and_key(repository):
    stored = {"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "owner": "Dana"}

    async def apply_update(app_id, fields):
        stored.update(fields)
        return stored.copy()

    repository.update.side_effect = apply_update
    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(repository).update("APP-1", ApplicationPatch(owner="Robin"))

    repository.update.assert_awaited_once_with("APP-1", {"owner": "Robin", "updated": "2025-02-03"})
    assert stored == {"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "owner": "Robin", "updated": "2025-02-03"}
    assert result == {"id": "APP-1", "name": "Alpha", "owner": "Robin", "updated": "2025-02-03"}


@pytest.mark.asyncio
async def test_update_missing_returns_none(repository):
    repository.update.return_value = None
    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(repository).update("missing", ApplicationPatch(owner="Robin"))

    assert result is None
    repository.update.assert_awaited_once_with("missing", {"owner": "Robin", "updated": "2025-02-03"})
