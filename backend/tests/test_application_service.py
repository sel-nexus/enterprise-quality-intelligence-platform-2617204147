"""Test application service behavior against isolated MongoDB databases."""
from datetime import datetime, timezone
import os
from unittest.mock import patch
from uuid import uuid4

import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from pymongo.errors import DuplicateKeyError

from app.core.seed import seed_database
from app.repositories.applications import ApplicationRepository
from app.schemas.applications import ApplicationCreate, ApplicationPatch
from app.services.applications import ApplicationService


@pytest_asyncio.fixture
async def mongo_database():
    """Provide a disposable, uniquely named MongoDB database per test."""
    client = AsyncMongoClient(os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000)
    name = f'eqip_application_service_{uuid4().hex}'
    db = client[name]
    try:
        await db.applications.create_index('name_key', unique=True)
        yield db
    finally:
        await client.drop_database(name)
        await client.close()


@pytest.mark.asyncio
async def test_list_presents_records_and_preserves_pagination(mongo_database):
    await mongo_database.applications.insert_many([
        {"_id": f"APP-{number}", "name": name, "name_key": name.casefold()}
        for number, name in enumerate(("First", "Second", "Third", "Alpha", "Beta", "Sixth", "Seventh"))
    ])

    page = await ApplicationService(ApplicationRepository(mongo_database)).list(2, 3)

    assert page == {"items": [{"id": "APP-3", "name": "Alpha"},
                              {"id": "APP-4", "name": "Beta"}],
                    "total": 7, "limit": 2, "offset": 3}
    assert await mongo_database.applications.count_documents({}) == 7


@pytest.mark.asyncio
async def test_get_found_converts_id_and_hides_internal_key(mongo_database):
    document = {"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "score": 70}
    await mongo_database.applications.insert_one(document)

    result = await ApplicationService(ApplicationRepository(mongo_database)).get("APP-1")

    assert result == {"id": "APP-1", "name": "Alpha", "score": 70}
    assert await mongo_database.applications.find_one({"_id": "APP-1"}) == document


@pytest.mark.asyncio
async def test_get_missing_returns_none(mongo_database):
    assert await ApplicationService(ApplicationRepository(mongo_database)).get("missing") is None
    assert await mongo_database.applications.find_one({"_id": "missing"}) is None


@pytest.mark.asyncio
async def test_create_sends_normalized_document_and_returns_public_record(mongo_database):
    payload = ApplicationCreate(name="  Straße Gateway  ", owner="Dana", segment="Insurance", capability="Benefits")

    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(ApplicationRepository(mongo_database)).create(payload)

    stored = await mongo_database.applications.find_one({"_id": result["id"]})
    assert stored == {**payload.model_dump(), "_id": result["id"],
                      "name_key": "strasse gateway", "updated": "2025-02-03"}
    assert result["id"].startswith("APP-") and len(result["id"]) == 36
    assert result == {"id": stored["_id"], **payload.model_dump(), "updated": "2025-02-03"}
    clock.now.assert_called_once_with(timezone.utc)


@pytest.mark.asyncio
async def test_update_with_name_normalizes_key_and_returns_updated_state(mongo_database):
    original = {"_id": "APP-1", "name": "Old", "name_key": "old", "owner": "Dana", "score": 50}
    await mongo_database.applications.insert_one(original.copy())
    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(ApplicationRepository(mongo_database)).update("APP-1", ApplicationPatch(name="  Straße  ", score=65))

    stored = await mongo_database.applications.find_one({"_id": "APP-1"})
    assert stored == {**original, "name": "Straße", "name_key": "strasse", "score": 65, "updated": "2025-02-03"}
    assert result == {"id": "APP-1", "name": "Straße", "owner": "Dana", "score": 65, "updated": "2025-02-03"}


@pytest.mark.asyncio
async def test_update_without_name_preserves_name_and_key(mongo_database):
    await mongo_database.applications.insert_one({"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "owner": "Dana"})
    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(ApplicationRepository(mongo_database)).update("APP-1", ApplicationPatch(owner="Robin"))

    stored = await mongo_database.applications.find_one({"_id": "APP-1"})
    assert stored == {"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "owner": "Robin", "updated": "2025-02-03"}
    assert result == {"id": "APP-1", "name": "Alpha", "owner": "Robin", "updated": "2025-02-03"}


@pytest.mark.asyncio
async def test_update_missing_returns_none(mongo_database):
    original = {"_id": "APP-1", "name": "Alpha", "name_key": "alpha", "owner": "Dana"}
    await mongo_database.applications.insert_one(original.copy())
    with patch("app.services.applications.datetime") as clock:
        clock.now.return_value = datetime(2025, 2, 3, tzinfo=timezone.utc)
        result = await ApplicationService(ApplicationRepository(mongo_database)).update("missing", ApplicationPatch(owner="Robin"))

    assert result is None
    assert await mongo_database.applications.find_one({"_id": "missing"}) is None
    assert await mongo_database.applications.find_one({"_id": "APP-1"}) == original
    assert await mongo_database.applications.count_documents({}) == 1


@pytest_asyncio.fixture
async def mongo_service(mongo_database):
    """Provide a real service bound to a disposable seeded database."""
    await mongo_database.test_assets.create_index([('applicationId', 1), ('name_key', 1)], unique=True)
    await seed_database(mongo_database)
    return ApplicationService(ApplicationRepository(mongo_database)), mongo_database


@pytest.mark.asyncio
async def test_real_mongo_service_create_update_reread_and_duplicate(mongo_service):
    service, db = mongo_service
    payload = ApplicationCreate(name='  Straße Gateway  ', owner='Dana', segment='Insurance', capability='Benefits')
    created = await service.create(payload)
    stored = await db.applications.find_one({'_id': created['id']})
    assert stored['name'] == 'Straße Gateway' and stored['name_key'] == 'strasse gateway'
    assert await service.get(created['id']) == created
    updated = await service.update(created['id'], ApplicationPatch(name='Revised Gateway', owner='Robin', score=65))
    stored = await db.applications.find_one({'_id': created['id']})
    assert stored['name_key'] == 'revised gateway' and stored['owner'] == 'Robin' and stored['score'] == 65
    assert await service.get(created['id']) == updated
    with pytest.raises(DuplicateKeyError):
        await service.create(ApplicationCreate(name='  REVISED GATEWAY ', owner='Dana', segment='Insurance', capability='Benefits'))
    assert await db.applications.count_documents({}) == 201
    assert await service.update('missing', ApplicationPatch(owner='Robin')) is None
    assert await db.applications.find_one({'_id': 'missing'}) is None
    assert await service.get('missing') is None


@pytest.mark.asyncio
async def test_real_mongo_service_pagination_and_counts(mongo_service):
    service, db = mongo_service
    first = await service.list(100, 0)
    second = await service.list(100, 100)
    tail = await service.list(100, 200)
    ids = [item['id'] for page in (first, second) for item in page['items']]
    assert len(ids) == len(set(ids)) == 200 and ids == sorted(ids)
    assert first['total'] == second['total'] == tail['total'] == 200
    assert (first['limit'], second['offset'], tail['offset'], tail['items']) == (100, 100, 200, [])
    assert await db.applications.count_documents({}) == 200
