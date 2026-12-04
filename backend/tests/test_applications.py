"""Exercise the real API against a uniquely named MongoDB test database."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.main import create_app


@pytest.mark.asyncio
async def test_inventory_api_and_persistence_across_lifespans():
    """Validate seeded data, writes, errors, counts, and a fresh app restart."""
    uri = os.getenv("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017")
    db_name = f"eqip_test_{uuid4().hex}"
    settings = Settings(mongodb_uri=uri, mongodb_db=db_name, seed_on_startup=True)
    app = create_app(settings)
    payload = {"name": "Benefits Gateway", "owner": "Dana Fox", "segment": "Insurance", "capability": "Benefits", "technology": "Java"}
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                assert (await client.get("/api/health")).json() == {"status": "ok"}
                listing = await client.get("/api/v1/applications", params={"limit": 2, "offset": 1})
                assert listing.status_code == 200
                assert listing.json()["total"] == 5 and len(listing.json()["items"]) == 2
                assert (await client.get("/api/v1/applications", params={"limit": 101})).status_code == 422
                assert (await client.get("/api/v1/applications", params={"offset": -1})).status_code == 422
                assert (await client.get("/api/v1/applications/APP-101")).json()["name"] == "Claims Hub"
                assert (await client.get("/api/v1/applications/missing")).status_code == 404
                assert (await client.post("/api/v1/applications", json={**payload, "name": "  "})).status_code == 422
                assert (await client.post("/api/v1/applications", json={**payload, "segment": "Invalid"})).status_code == 422
                assert (await client.post("/api/v1/applications", json={**payload, "score": 101})).status_code == 422
                created = await client.post("/api/v1/applications", json=payload)
                assert created.status_code == 201
                app_id = created.json()["id"]
                assert (await client.post("/api/v1/applications", json={**payload, "name": " BENEFITS GATEWAY "})).status_code == 409
                assert (await client.patch(f"/api/v1/applications/{app_id}", json={})).status_code == 422
                assert (await client.patch(f"/api/v1/applications/{app_id}", json={"owner": None})).status_code == 422
                assert (await client.patch("/api/v1/applications/missing", json={"owner": "Dana"})).status_code == 404
                assert (await client.patch(f"/api/v1/applications/{app_id}", json={"name": "Claims Hub"})).status_code == 409
                updated = await client.patch(f"/api/v1/applications/{app_id}", json={"owner": "Robin Fox", "score": 65, "criticality": "High"})
                assert updated.status_code == 200 and updated.json()["owner"] == "Robin Fox"
                counts = (await client.get("/api/v1/overview")).json()
                assert counts == {"total_applications": 6, "high_criticality": 3, "in_production": 4, "below_quality_70": 2}
        restarted = create_app(settings)
        async with restarted.router.lifespan_context(restarted):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url="http://test") as client:
                assert (await client.get(f"/api/v1/applications/{app_id}")).json()["owner"] == "Robin Fox"
                assert (await client.get("/api/v1/overview")).json()["total_applications"] == 6
    finally:
        await cleanup.drop_database(db_name)
        await cleanup.close()


@pytest_asyncio.fixture
async def isolated_api():
    """Run each case against its own seeded MongoDB database and remove it."""
    uri = os.getenv("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017")
    db_name = f"eqip_test_{uuid4().hex}"
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=db_name, seed_on_startup=True))
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                yield client, cleanup[db_name]
    finally:
        try:
            await cleanup.drop_database(db_name)
        finally:
            await cleanup.close()


@pytest.mark.asyncio
async def test_invalid_input_rejected_without_mutating_inventory(isolated_api):
    client, db = isolated_api
    payload = {"name": "New Application", "owner": "Dana", "segment": "Insurance", "capability": "Benefits"}
    for changes in ({"name": "   "}, {"segment": "Invalid"}, {"score": 101},
                    {"score": -1}, {"score": "70"}, {"unexpected": "value"}):
        assert (await client.post("/api/v1/applications", json={**payload, **changes})).status_code == 422
    for changes in ({}, {"owner": None}, {"name": " "}, {"score": 101}):
        assert (await client.patch("/api/v1/applications/APP-101", json=changes)).status_code == 422
    assert (await client.get("/api/v1/applications", params={"limit": 0})).status_code == 422
    assert (await client.get("/api/v1/applications", params={"offset": -1})).status_code == 422
    assert await db.applications.count_documents({}) == 5
    assert (await db.applications.find_one({"_id": "APP-101"}))["name"] == "Claims Hub"


@pytest.mark.asyncio
async def test_missing_application_get_and_patch_return_404(isolated_api):
    client, db = isolated_api
    for response in (await client.get("/api/v1/applications/missing"),
                     await client.patch("/api/v1/applications/missing", json={"owner": "Dana"})):
        assert response.status_code == 404
        assert response.json()["detail"] == "Application not found"
    assert await db.applications.find_one({"_id": "missing"}) is None
    assert await db.applications.count_documents({}) == 5


@pytest.mark.asyncio
async def test_unique_names_and_stable_pagination_in_mongodb(isolated_api):
    client, db = isolated_api
    payload = {"name": "Straße Gateway", "owner": "Dana", "segment": "Insurance", "capability": "Benefits"}
    created = await client.post("/api/v1/applications", json=payload)
    assert created.status_code == 201
    app_id = created.json()["id"]
    assert (await db.applications.find_one({"_id": app_id}))["name_key"] == "strasse gateway"
    assert (await client.post("/api/v1/applications", json={**payload, "name": " STRASSE GATEWAY "})).status_code == 409
    assert (await client.patch(f"/api/v1/applications/{app_id}", json={"name": " CLAIMS HUB "})).status_code == 409
    assert (await client.get(f"/api/v1/applications/{app_id}")).json()["name"] == "Straße Gateway"
    assert await db.applications.count_documents({}) == 6

    pages = [await client.get("/api/v1/applications", params={"limit": 2, "offset": offset})
             for offset in (0, 2, 4, 6)]
    assert all(page.status_code == 200 for page in pages)
    assert all(page.json()["total"] == 6 and page.json()["limit"] == 2 for page in pages)
    assert [page.json()["offset"] for page in pages] == [0, 2, 4, 6]
    assert [len(page.json()["items"]) for page in pages] == [2, 2, 2, 0]
    ids = [item["id"] for page in pages for item in page.json()["items"]]
    assert ids == sorted(ids) and len(set(ids)) == 6 and app_id in ids
