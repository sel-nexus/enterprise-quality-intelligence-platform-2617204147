"""Exercise testing HTTP routes against an isolated real Mongo database."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.main import create_app


@pytest_asyncio.fixture
async def api():
    """Start a seeded isolated database and remove it after each case."""
    uri = os.getenv("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017")
    name = f"eqip_testing_{uuid4().hex}"
    settings = Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True)
    app = create_app(settings)
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                yield client, cleanup[name], settings
    finally:
        await cleanup.drop_database(name)
        await cleanup.close()


def schedule():
    """Return an editable linked schedule."""
    return {"name": "Nightly", "applicationId": "APP-101", "suiteId": "SUITE-201", "environment": "QA", "frequency": "Daily", "time": "08:30", "timezone": "America/New_York", "owner": "Dana"}


def asset():
    """Return an editable linked test asset."""
    return {"name": "New coverage", "applicationId": "APP-101", "suiteId": "SUITE-201", "type": "API", "automation": "Automated", "owner": "Dana", "priority": "High", "requirement": "STORY-100"}


@pytest.mark.asyncio
async def test_lists_detail_filters_and_validation(api):
    client, db, _ = api
    for kind, total in [("test-assets", 20), ("test-suites", 5), ("executions", 5), ("schedules", 1)]:
        response = await client.get(f"/api/v1/testing/{kind}", params={"limit": 2, "offset": 0})
        assert response.status_code == 200 and response.json()["total"] == total
        assert len(response.json()["items"]) == min(2, total)
        assert (await client.get(f"/api/v1/testing/{kind}", params={"limit": 101})).status_code == 422
        assert (await client.get(f"/api/v1/testing/{kind}/missing")).status_code == 404
    assert (await client.get('/api/v1/testing/test-assets', params={"applicationId": "APP-101", "suiteId": "SUITE-201"})).json()["total"] == 4
    assert (await client.get('/api/v1/testing/test-suites/SUITE-201')).json()["name"] == "Claims regression suite"
    assert (await client.get('/api/v1/testing/executions/EX-501')).json()["suiteId"] == "SUITE-201"
    assert (await client.get('/api/v1/testing/schedules/SCH-1')).json()["status"] == "Active"
    assert (await client.get('/api/v1/testing/unknown')).status_code == 422
    assert await db.test_assets.count_documents({}) == 20


@pytest.mark.asyncio
async def test_schedule_lifecycle_and_invalid_writes(api):
    client, db, _ = api
    base = '/api/v1/testing/schedules'
    for changes in ({"name": " "}, {"frequency": "Yearly"}, {"time": "99:00"}, {"timezone": "Bad/Zone"}, {"suiteId": "SUITE-202"}, {"unknown": "x"}):
        assert (await client.post(base, json={**schedule(), **changes})).status_code == 422
    assert await db.schedules.count_documents({}) == 1
    response = await client.post(base, json=schedule())
    assert response.status_code == 201
    record_id = response.json()["id"]
    for action, status in [("pause", "Paused"), ("resume", "Active"), ("disable", "Disabled")]:
        assert (await client.post(f'{base}/{record_id}/{action}')).json()["status"] == status
        assert (await db.schedules.find_one({"_id": record_id}))["status"] == status
    assert (await client.put(f'{base}/{record_id}', json={**schedule(), "name": "Revised"})).json()["name"] == "Revised"
    assert (await client.put(f'{base}/missing', json=schedule())).status_code == 404
    assert (await client.post(f'{base}/missing/pause')).status_code == 404
    assert (await client.post(f'{base}/{record_id}/unknown')).status_code == 422
    assert (await client.delete(f'{base}/{record_id}')).status_code == 204
    assert (await client.delete(f'{base}/{record_id}')).status_code == 404


@pytest.mark.asyncio
async def test_asset_lifecycle_and_conflicts(api):
    client, db, _ = api
    base = '/api/v1/testing/test-assets'
    assert (await client.post(base, json={**asset(), "suiteId": "SUITE-202"})).status_code == 422
    assert (await client.post(base, json={**asset(), "automation": "wrong"})).status_code == 422
    created = await client.post(base, json=asset())
    assert created.status_code == 201 and created.json()["approval"] == "Draft"
    record_id = created.json()["id"]
    assert (await client.post(base, json={**asset(), "name": " NEW COVERAGE "})).status_code == 409
    assert (await client.post(f'{base}/{record_id}/approve')).json()["approval"] == "Approved"
    assert (await client.put(f'{base}/{record_id}', json={**asset(), "owner": "Robin"})).json()["approval"] == "Draft"
    clone = await client.post(f'{base}/{record_id}/clone')
    assert clone.status_code == 200 and clone.json()["id"] != record_id
    assert (await client.post(f'{base}/{record_id}/retire')).json()["status"] == "Retired"
    assert (await client.put(f'{base}/{record_id}', json=asset())).status_code == 409
    assert (await client.post(f'{base}/{record_id}/approve')).status_code == 409
    assert (await client.post(f'{base}/missing/clone')).status_code == 404
    assert (await db.test_assets.find_one({"_id": record_id}))["owner"] == "Robin"


@pytest.mark.asyncio
async def test_persistence_and_idempotent_seed_across_lifespans(api):
    client, db, settings = api
    saved = (await client.post('/api/v1/testing/schedules', json=schedule())).json()
    await client.post(f"/api/v1/testing/schedules/{saved['id']}/pause")
    await client.post('/api/v1/testing/test-assets/TC-1000/retire')
    assert (await client.delete('/api/v1/testing/schedules/SCH-1')).status_code == 204
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url="http://test") as other:
            assert (await other.get(f"/api/v1/testing/schedules/{saved['id']}")).json()["status"] == "Paused"
            assert (await other.get('/api/v1/testing/test-assets/TC-1000')).json()["status"] == "Retired"
            assert (await other.get('/api/v1/testing/test-assets')).json()["total"] == 20
            assert (await other.get('/api/v1/testing/schedules/SCH-1')).status_code == 404
    assert await db.schedules.count_documents({}) == 1
