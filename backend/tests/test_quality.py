"""Exercise release and governance APIs against isolated real MongoDB."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed import GATE_NAMES
from app.main import create_app


@pytest_asyncio.fixture
async def api():
    """Start and remove a unique seeded test database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_quality_{uuid4().hex}'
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


@pytest.mark.asyncio
async def test_bounded_lists_and_linked_details(api):
    client, db, _ = api
    for kind in ('releases', 'procedures'):
        result = await client.get(f'/api/v1/quality/{kind}', params={'limit': 2, 'offset': 1})
        assert result.status_code == 200
        assert result.json()['total'] == 5 and len(result.json()['items']) == 2
        assert (await client.get(f'/api/v1/quality/{kind}', params={'limit': 101})).status_code == 422
        assert (await client.get(f'/api/v1/quality/{kind}', params={'offset': -1})).status_code == 422
        assert (await client.get(f'/api/v1/quality/{kind}/missing')).status_code == 404
    record = (await client.get('/api/v1/quality/releases/REL-301')).json()
    assert [gate['name'] for gate in record['gates']] == GATE_NAMES
    assert record['applicationId'] == 'APP-101' and record['suiteId'] == 'SUITE-201'
    assert (await client.get('/api/v1/applications/APP-101')).status_code == 200
    assert (await client.get('/api/v1/testing/executions/EX-501')).status_code == 200
    procedure = (await client.get('/api/v1/quality/procedures/PROC-01')).json()
    assert procedure['releaseId'] == record['id'] and procedure['requiredEvidence']
    assert record['postDeployment']['validationStatus'] == 'Not performed'
    assert await db.releases.count_documents({}) == 5


@pytest.mark.asyncio
async def test_validation_decisions_and_restart_persistence(api):
    client, db, settings = api
    review = '/api/v1/quality/releases/REL-301/review'
    waiver = '/api/v1/quality/releases/REL-301/gates/GATE-14/waiver'
    for body in ({}, {'reviewer': ' ', 'reason': 'Valid reason', 'decision': 'Approved'}, {'reviewer': 'Dana', 'reason': 'ok', 'decision': 'Approved'}, {'reviewer': 'Dana', 'reason': 'Valid reason', 'decision': 'Unknown'}, {'reviewer': 'Dana', 'reason': 'Valid reason', 'decision': 'Approved', 'extra': 1}):
        assert (await client.post(review, json=body)).status_code == 422
    assert (await client.post(waiver, json={'reviewer': 'Dana', 'reason': ' '})).status_code == 422
    assert (await client.post('/api/v1/quality/releases/missing/review', json={'reviewer': 'Dana', 'reason': 'Checked', 'decision': 'Approved'})).status_code == 404
    assert (await client.post('/api/v1/quality/releases/REL-301/gates/missing/waiver', json={'reviewer': 'Dana', 'reason': 'Checked'})).status_code == 404
    response = await client.post(review, json={'reviewer': 'Dana', 'reason': 'Evidence reviewed', 'decision': 'Approved'})
    assert response.status_code == 200 and response.json()['reviewStatus'] == 'Approved'
    response = await client.post(waiver, json={'reviewer': 'Dana', 'reason': 'Accepted for demo'})
    assert response.status_code == 200 and response.json()['gates'][13]['status'] == 'Waived'
    assert response.json()['recommendation'] == 'Ready with Risk'
    assert len((await db.releases.find_one({'_id': 'REL-301'}))['history']) == 2
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            record = (await other.get('/api/v1/quality/releases/REL-301')).json()
            assert record['reviewStatus'] == 'Approved' and record['gates'][13]['status'] == 'Waived'
            assert len(record['history']) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,prefix', [('releases', 'REL-30'), ('procedures', 'PROC-0')])
async def test_pagination_returns_ordered_nonoverlapping_pages_and_empty_tail(api, kind, prefix):
    client, _, _ = api
    first = await client.get(f'/api/v1/quality/{kind}', params={'limit': 2, 'offset': 0})
    second = await client.get(f'/api/v1/quality/{kind}', params={'limit': 2, 'offset': 2})
    tail = await client.get(f'/api/v1/quality/{kind}', params={'limit': 2, 'offset': 5})
    assert first.status_code == second.status_code == tail.status_code == 200
    assert [item['id'] for item in first.json()['items']] == [prefix + '1', prefix + '2']
    assert [item['id'] for item in second.json()['items']] == [prefix + '3', prefix + '4']
    assert (second.json()['total'], second.json()['limit'], second.json()['offset']) == (5, 2, 2)
    assert tail.json() == {'items': [], 'total': 5, 'limit': 2, 'offset': 5}


@pytest.mark.asyncio
@pytest.mark.parametrize('params', [{'limit': 0}, {'limit': 101}, {'offset': -1}, {'limit': 'bad'}])
async def test_invalid_pagination_returns_422(api, params):
    client, _, _ = api
    response = await client.get('/api/v1/quality/releases', params=params)
    assert response.status_code == 422
    assert response.json()['detail']


@pytest.mark.asyncio
@pytest.mark.parametrize('path', ['/api/v1/quality/releases/missing', '/api/v1/quality/procedures/missing'])
async def test_missing_detail_returns_404(api, path):
    client, _, _ = api
    response = await client.get(path)
    assert response.status_code == 404
    assert response.json()['detail'] == 'Record not found'


@pytest.mark.asyncio
@pytest.mark.parametrize('path,body,detail', [
    ('/api/v1/quality/releases/missing/review', {'reviewer': 'Dana', 'reason': 'Reviewed', 'decision': 'Approved'}, 'Release not found'),
    ('/api/v1/quality/releases/missing/gates/GATE-14/waiver', {'reviewer': 'Dana', 'reason': 'Reviewed'}, 'Release or gate not found'),
    ('/api/v1/quality/releases/REL-301/gates/GATE-99/waiver', {'reviewer': 'Dana', 'reason': 'Reviewed'}, 'Release or gate not found'),
])
async def test_missing_write_target_returns_404_without_mutation(api, path, body, detail):
    client, db, _ = api
    before = await db.releases.find_one({'_id': 'REL-301'})
    response = await client.post(path, json=body)
    assert response.status_code == 404 and response.json()['detail'] == detail
    assert await db.releases.find_one({'_id': 'REL-301'}) == before


@pytest.mark.asyncio
@pytest.mark.parametrize('path,body', [
    ('/api/v1/quality/releases/REL-301/review', {}),
    ('/api/v1/quality/releases/REL-301/review', {'reviewer': ' ', 'reason': 'Reviewed', 'decision': 'Approved'}),
    ('/api/v1/quality/releases/REL-301/review', {'reviewer': 'Dana', 'reason': 'Reviewed', 'decision': 'Unknown'}),
    ('/api/v1/quality/releases/REL-301/review', {'reviewer': 'Dana', 'reason': 'Reviewed', 'decision': 'Approved', 'extra': True}),
    ('/api/v1/quality/releases/REL-301/gates/GATE-14/waiver', {}),
    ('/api/v1/quality/releases/REL-301/gates/GATE-14/waiver', {'reviewer': 'Dana', 'reason': '  '}),
    ('/api/v1/quality/releases/REL-301/gates/GATE-14/waiver', {'reviewer': 'Dana', 'reason': 'Reviewed', 'extra': True}),
])
async def test_invalid_decision_payload_returns_422_without_mutation(api, path, body):
    client, db, _ = api
    before = await db.releases.find_one({'_id': 'REL-301'})
    response = await client.post(path, json=body)
    assert response.status_code == 422 and response.json()['detail']
    assert await db.releases.find_one({'_id': 'REL-301'}) == before


@pytest.mark.asyncio
@pytest.mark.parametrize('path,payload,field,expected,event_type', [
    ('/api/v1/quality/releases/REL-301/review', {'reviewer': 'Dana', 'reason': 'Evidence reviewed', 'decision': 'Approved'}, 'reviewStatus', 'Approved', 'Review'),
    ('/api/v1/quality/releases/REL-301/gates/GATE-14/waiver', {'reviewer': 'Dana', 'reason': 'Exception accepted'}, 'gate', 'Waived', 'Waiver'),
])
async def test_individual_write_survives_app_restart_with_audit(api, path, payload, field, expected, event_type):
    client, db, settings = api
    response = await client.post(path, json=payload)
    assert response.status_code == 200
    stored = await db.releases.find_one({'_id': 'REL-301'})
    assert len(stored['history']) == 1
    assert stored['history'][0]['type'] == event_type
    assert stored['history'][0]['reviewer'] == payload['reviewer']
    assert stored['history'][0]['reason'] == payload['reason']
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            result = await other.get('/api/v1/quality/releases/REL-301')
            assert result.status_code == 200
            record = result.json()
            actual = record['gates'][13]['status'] if field == 'gate' else record[field]
            assert actual == expected
            assert record['history'] == stored['history']
            assert record['recommendation'] == 'Ready with Risk'
