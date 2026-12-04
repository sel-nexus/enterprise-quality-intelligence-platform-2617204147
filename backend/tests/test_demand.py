"""Exercise demand HTTP routes with an isolated real Mongo database."""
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
    """Start a seeded application and remove its uniquely named database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_demand_{uuid4().hex}'
    settings = Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True)
    app = create_app(settings)
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                yield client, cleanup[name], settings
    finally:
        await cleanup.drop_database(name)
        await cleanup.close()


def payload():
    """Build a valid intake referencing a seeded application."""
    return {'initiative': 'New service tests', 'requestType': 'Test Automation Request', 'requestor': 'Dana',
            'segment': 'Insurance', 'portfolio': 'Insurance', 'applicationId': 'APP-101',
            'priority': 'High', 'risk': 'Medium', 'requestedDate': '2026-01-01',
            'goLiveDate': '2026-03-01', 'estimatedFte': 2.5}


@pytest.mark.asyncio
async def test_seed_pages_capacity_and_linked_application(api):
    client, db, _ = api
    page = await client.get('/api/v1/demand', params={'limit': 2, 'offset': 1})
    assert page.status_code == 200 and page.json()['total'] == 5
    assert [row['id'] for row in page.json()['items']] == ['DEM-102', 'DEM-103']
    first = (await client.get('/api/v1/demand/DEM-101')).json()
    assert first['applicationId'] == 'APP-101'
    assert (await client.get('/api/v1/applications/APP-101')).json()['name'] == first['application']
    capacity = (await client.get('/api/v1/demand/capacity', params={'limit': 100})).json()
    assert capacity['total'] == 60 and len({row['month'] for row in capacity['items']}) == 12
    assert all(row['confidenceLowFte'] <= row['forecastDemandFte'] <= row['confidenceHighFte'] for row in capacity['items'])
    assert await db.demand.count_documents({}) == 5


@pytest.mark.asyncio
@pytest.mark.parametrize('path', ['/api/v1/demand', '/api/v1/demand/capacity'])
@pytest.mark.parametrize('params', [{'limit': 0}, {'limit': 101}, {'offset': -1}])
async def test_invalid_page_bounds(api, path, params):
    client, _, _ = api
    assert (await client.get(path, params=params)).status_code == 422


@pytest.mark.asyncio
async def test_create_triage_approval_and_restart_persistence(api):
    client, db, settings = api
    result = await client.post('/api/v1/demand', json=payload())
    assert result.status_code == 201
    item = result.json()
    assert item['status'] == 'New' and item['application'] == 'Claims Hub'
    record_id = item['id']
    assert (await db.demand.find_one({'_id': record_id}))['estimatedFte'] == 2.5
    triage = await client.post(f'/api/v1/demand/{record_id}/triage', json={'status': 'Queued', 'actor': 'Dana', 'reason': 'Ready for review'})
    assert triage.status_code == 200 and triage.json()['status'] == 'Queued'
    approval = await client.post(f'/api/v1/demand/{record_id}/approval', json={'decision': 'Approved', 'actor': 'Lee', 'reason': 'Capacity confirmed', 'committedFte': 2})
    assert approval.status_code == 200 and approval.json()['committedFte'] == 2
    stored = await db.demand.find_one({'_id': record_id})
    assert stored['status'] == 'Approved' and len(stored['history']) == 3
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            reread = (await other.get(f'/api/v1/demand/{record_id}')).json()
            assert reread['approvalStatus'] == 'Approved' and reread['history'] == stored['history']
            assert (await other.get('/api/v1/demand')).json()['total'] == 6


@pytest.mark.asyncio
async def test_rejects_invalid_and_missing_writes_without_mutation(api):
    client, db, _ = api
    for change in ({'initiative': ' '}, {'estimatedFte': -1}, {'goLiveDate': '2025-01-01'}, {'requestType': 'Other'}, {'unexpected': True}):
        assert (await client.post('/api/v1/demand', json={**payload(), **change})).status_code == 422
    assert (await client.post('/api/v1/demand', json={**payload(), 'applicationId': 'missing'})).status_code == 404
    assert (await client.get('/api/v1/demand/missing')).status_code == 404
    assert (await client.post('/api/v1/demand/missing/triage', json={'status': 'Queued', 'actor': 'Dana', 'reason': 'Reviewed'})).status_code == 404
    assert (await client.post('/api/v1/demand/missing/approval', json={'decision': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed', 'committedFte': 1})).status_code == 404
    assert (await client.post('/api/v1/demand/DEM-101/approval', json={'decision': 'Rejected', 'actor': 'Dana', 'reason': 'Reviewed', 'committedFte': 1})).status_code == 422
    assert (await client.post('/api/v1/demand/DEM-101/triage', json={'status': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed'})).status_code == 422
    assert await db.demand.count_documents({}) == 5
