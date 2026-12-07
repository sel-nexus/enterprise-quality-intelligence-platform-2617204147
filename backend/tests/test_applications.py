"""Exercise the real API against a uniquely named MongoDB test database."""
import os
import socket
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
                health = await client.get("/api/health")
                assert health.status_code == 200
                assert health.json() == {"status": "ok"}
                listing = await client.get("/api/v1/applications", params={"limit": 2, "offset": 1})
                assert listing.status_code == 200
                assert listing.json()["total"] == 200 and len(listing.json()["items"]) == 2
                assert (await client.get("/api/v1/applications", params={"limit": 101})).status_code == 422
                assert (await client.get("/api/v1/applications", params={"offset": -1})).status_code == 422
                detail = await client.get("/api/v1/applications/APP-101")
                assert detail.status_code == 200
                assert detail.json()["name"] == "Claims Hub"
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
                overview = await client.get("/api/v1/overview")
                assert overview.status_code == 200
                counts = overview.json()
                assert counts == {"total_applications": 201, "high_criticality": 68, "in_production": 53, "below_quality_70": 67}
        restarted = create_app(settings)
        async with restarted.router.lifespan_context(restarted):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url="http://test") as client:
                detail = await client.get(f"/api/v1/applications/{app_id}")
                assert detail.status_code == 200
                assert detail.json()["owner"] == "Robin Fox"
                overview = await client.get("/api/v1/overview")
                assert overview.status_code == 200
                assert overview.json()["total_applications"] == 201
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
    assert await db.applications.count_documents({}) == 200
    assert (await db.applications.find_one({"_id": "APP-101"}))["name"] == "Claims Hub"


@pytest.mark.asyncio
async def test_missing_application_get_and_patch_return_404(isolated_api):
    client, db = isolated_api
    for response in (await client.get("/api/v1/applications/missing"),
                     await client.patch("/api/v1/applications/missing", json={"owner": "Dana"})):
        assert response.status_code == 404
        assert response.json()["detail"] == "Application not found"
    assert await db.applications.find_one({"_id": "missing"}) is None
    assert await db.applications.count_documents({}) == 200


@pytest.mark.asyncio
async def test_master_catalog_filters_links_pagination_and_validation(isolated_api):
    """Exercise seeded references and filtering through the real MongoDB API."""
    client, db = isolated_api
    for kind, expected in [('apis', 5), ('dependencies', 5), ('ownership', 15)]:
        url = f'/api/v1/application-master/{kind}'
        page = await client.get(url, params={'limit': 2, 'offset': 1})
        assert page.status_code == 200
        assert page.json()['total'] == expected and len(page.json()['items']) == 2
        assert page.json()['offset'] == 1
        assert (await client.get(url, params={'limit': 101})).status_code == 422
        assert (await client.get(url, params={'offset': -1})).status_code == 422
        assert (await client.get(url, params={'segment': 'Unknown'})).status_code == 422
        assert (await client.get(url, params={'applicationId': 'missing'})).status_code == 404
        response = await client.get(url, params={'search': '.*'})
        assert response.status_code == 200
        assert response.json()['total'] == 0
        selected = await client.get(url, params={'applicationId': 'APP-101', 'segment': 'Insurance'})
        assert selected.status_code == 200
        assert all(row['applicationId'] == 'APP-101' and row['application'] == 'Claims Hub' for row in selected.json()['items'])
        assert selected.json()['total'] == (3 if kind == 'ownership' else 1)
        response = await client.get(url, params={'applicationId': 'APP-101', 'segment': 'Growth'})
        assert response.status_code == 200
        assert response.json()['total'] == 0
    assert (await client.get('/api/v1/application-master/invalid')).status_code == 422
    response = await client.get('/api/v1/application-master/dependencies', params={'search': 'Care Connect'})
    assert response.status_code == 200
    dep = response.json()['items'][0]
    assert dep['applicationId'] == 'APP-101' and dep['targetApplicationId'] == 'APP-102'
    response = await client.get('/api/v1/application-master/ownership', params={'search': 'nora.flores'})
    assert response.status_code == 200
    assert response.json()['items'][0]['category'] == 'Technology Owner'
    await db.application_master_records.insert_one({'_id': 'orphan', 'kind': 'dependencies', 'applicationId': 'APP-101', 'targetApplicationId': 'missing', 'name': 'Orphan', 'category': 'Upstream', 'description': 'Broken reference'})
    response = await client.get('/api/v1/application-master/dependencies', params={'search': 'Orphan'})
    assert response.status_code == 200
    assert response.json()['total'] == 0
    response = await client.patch('/api/v1/applications/APP-102', json={'name': 'Care Revised'})
    assert response.status_code == 200
    response = await client.get('/api/v1/application-master/dependencies', params={'search': 'Care Revised'})
    assert response.status_code == 200
    assert response.json()['items'][0]['targetApplication'] == 'Care Revised'


@pytest.mark.asyncio
@pytest.mark.parametrize('kind', ['apis', 'dependencies', 'ownership'])
@pytest.mark.parametrize('field,value,status', [
    ('search', '', 422), ('search', 'x' * 100, 200), ('search', 'x' * 101, 422),
    ('applicationId', '', 422), ('applicationId', 'x' * 100, 404),
    ('applicationId', 'x' * 101, 422),
])
async def test_master_filter_length_boundaries_preserve_stored_data(isolated_api, kind, field, value, status):
    """Bound both filters while preserving catalog and application documents."""
    client, db = isolated_api
    applications = await db.applications.find({}).sort('_id', 1).to_list(None)
    records = await db.application_master_records.find({}).sort('_id', 1).to_list(None)
    response = await client.get(f'/api/v1/application-master/{kind}', params={field: value})
    assert response.status_code == status
    if status == 200:
        assert response.json() == {'items': [], 'total': 0, 'limit': 50, 'offset': 0}
    if status == 404:
        assert response.json()['detail'] == 'Application not found'
    assert await db.applications.find({}).sort('_id', 1).to_list(None) == applications
    assert await db.application_master_records.find({}).sort('_id', 1).to_list(None) == records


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
    detail = await client.get(f"/api/v1/applications/{app_id}")
    assert detail.status_code == 200
    assert detail.json()["name"] == "Straße Gateway"
    assert await db.applications.count_documents({}) == 201

    pages = [await client.get("/api/v1/applications", params={"limit": 2, "offset": offset})
             for offset in range(0, 202, 2)]
    assert all(page.status_code == 200 for page in pages)
    assert all(page.json()["total"] == 201 and page.json()["limit"] == 2 for page in pages)
    assert [page.json()["offset"] for page in pages] == list(range(0, 202, 2))
    assert [len(page.json()["items"]) for page in pages] == [2] * 100 + [1]
    tail = await client.get("/api/v1/applications", params={"limit": 2, "offset": 201})
    assert tail.status_code == 200
    assert tail.json() == {"items": [], "total": 201, "limit": 2, "offset": 201}
    ids = [item["id"] for page in pages for item in page.json()["items"]]
    assert ids == sorted(ids) and len(set(ids)) == 201 and app_id in ids


@pytest.mark.asyncio
async def test_overview_returns_503_without_database_details_when_mongo_unavailable():
    """Return a safe HTTP error when MongoDB cannot be reached."""
    with socket.socket() as reserved_port:
        reserved_port.bind(('127.0.0.1', 0))
        port = reserved_port.getsockname()[1]
        db_client = AsyncMongoClient(
            f'mongodb://127.0.0.1:{port}', serverSelectionTimeoutMS=100,
            connectTimeoutMS=100, directConnection=True,
        )
        app = create_app()
        app.state.database = db_client['private_database_name']
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
                base_url='http://test',
            ) as client:
                response = await client.get('/api/v1/overview')
            assert response.status_code == 503
            assert response.json() == {'detail': 'Database unavailable'}
            assert 'private_database_name' not in response.text
            assert str(port) not in response.text
        finally:
            await db_client.close()
