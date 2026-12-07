"""Exercise the EQE event log service and HTTP API against isolated MongoDB."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed import seed_eqe_log
from app.main import create_app
from app.repositories.eqe_log import EqeLogRepository
from app.services.eqe_log import EqeLogService


@pytest_asyncio.fixture
async def api():
    """Start the app against a unique database and remove it afterwards."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_log_{uuid4().hex}'
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True))
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                yield client, app.state.database
    finally:
        try:
            await cleanup.drop_database(name)
        finally:
            await cleanup.close()


@pytest.mark.asyncio
async def test_seeded_pages_are_stable_and_linked(api):
    """Return real event pages and resolvable local references."""
    client, db = api
    first_response = await client.get('/api/v1/eqe-log', params={'limit': 5})
    second_response = await client.get('/api/v1/eqe-log', params={'limit': 5, 'offset': 5})
    assert first_response.status_code == second_response.status_code == 200
    first = first_response.json()
    second = second_response.json()
    assert first['total'] == second['total'] == 15
    assert len(first['items']) == len(second['items']) == 5
    assert not {x['id'] for x in first['items']} & {x['id'] for x in second['items']}
    assert first['items'][0]['summary'] == 'Care release deployed'
    event = first['items'][0]
    application = await client.get(f"/api/v1/applications/{event['applicationId']}")
    assert application.status_code == 200
    assert application.json()['name'] == event['application']
    assert (await client.get(f"/api/v1/quality/releases/{event['releaseId']}")).status_code == 200
    execution = next(item for item in first['items'] if item['executionId'])
    assert (await client.get(f"/api/v1/testing/executions/{execution['executionId']}")).status_code == 200
    governance = next(item for item in first['items'] if item['procedureId'])
    assert (await client.get(f"/api/v1/quality/procedures/{governance['procedureId']}")).status_code == 200
    assert await db.eqe_events.count_documents({}) == 15
    tail_response = await client.get('/api/v1/eqe-log', params={'limit': 5, 'offset': 100})
    assert tail_response.status_code == 200
    tail = tail_response.json()
    assert tail == {'items': [], 'total': 15, 'limit': 5, 'offset': 100}


@pytest.mark.asyncio
async def test_filters_and_service_empty_intersection(api):
    """Apply independent filters in Mongo and retain counts for empty pages."""
    client, db = api
    for view in ['Deployments', 'Executions', 'Environments', 'Alerts', 'Governance']:
        response = await client.get('/api/v1/eqe-log', params={'view': view})
        assert response.status_code == 200
        assert response.json()['total'] > 0
        assert all(item['view'] == view for item in response.json()['items'])
    for category in ['Automation', 'Test Data', 'Execution', 'Service Virtualization', 'Governance']:
        response = await client.get('/api/v1/eqe-log', params={'category': category})
        assert response.status_code == 200 and response.json()['total'] > 0
        assert all(item['category'] == category for item in response.json()['items'])
    combined = await client.get('/api/v1/eqe-log', params={'view': 'Alerts', 'category': 'Execution'})
    assert combined.status_code == 200
    assert combined.json()['total'] == 1
    assert combined.json()['items'][0]['summary'] == 'Identity access check failed'
    service = EqeLogService(EqeLogRepository(db))
    empty = await service.list('Deployments', 'Service Virtualization', 5, 0)
    assert empty.total == 0 and empty.items == []
    page = await service.list('All', None, 2, 0)
    assert page.total == 15 and len(page.items) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize('params', [
    {'view': 'Bogus'}, {'category': 'Bogus'}, {'limit': 0}, {'limit': 101},
    {'offset': -1}, {'offset': 'bad'}, {'offset': 2147483648}, {'view': '{"$ne":"All"}'},
])
async def test_invalid_query_is_rejected(api, params):
    """Reject invalid bounds, enums, and operator-shaped text."""
    client, _ = api
    response = await client.get('/api/v1/eqe-log', params=params)
    assert response.status_code == 422 and response.json()['detail']


@pytest.mark.asyncio
async def test_seed_is_insert_only(api):
    """Keep existing events when the seed is run again."""
    client, db = api
    await db.eqe_events.update_one({'_id': 'EQE-001'}, {'$set': {'summary': 'Preserved history'}})
    await seed_eqe_log(db)
    assert await db.eqe_events.count_documents({}) == 15
    response = await client.get('/api/v1/eqe-log')
    assert response.status_code == 200
    assert response.json()['items'][0]['summary'] == 'Preserved history'
