"""Exercise environment operations against an isolated real Mongo database."""
import asyncio
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pydantic import ValidationError
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.main import create_app
from app.schemas.environments import ReadinessInput, ReservationInput


@pytest_asyncio.fixture
async def api():
    """Create and later remove a uniquely named seeded test database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_environment_test_{uuid4().hex}'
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


def test_schema_rejects_invalid_windows_and_inconsistent_readiness():
    """Enforce time zones, ordering and readiness prerequisites."""
    valid = {'actor': ' Demo ', 'purpose': 'Regression', 'start': '2030-01-01T10:00:00Z', 'end': '2030-01-01T11:00:00Z'}
    assert ReservationInput(**valid).actor == 'Demo'
    for invalid in ({**valid, 'start': '2030-01-01T10:00:00'}, {**valid, 'end': valid['start']}, {**valid, 'actor': ' '}):
        with pytest.raises(ValidationError):
            ReservationInput(**invalid)
    with pytest.raises(ValidationError):
        ReadinessInput(actor='Demo', availability='Unavailable', health='Healthy', dataRefreshStatus='Ready', readiness='Ready', note='Checked')


@pytest.mark.asyncio
async def test_inventory_filter_pagination_and_linked_records(api):
    """Filter by stored fields and retain working application and release links."""
    client, db, _ = api
    result = await client.get('/api/v1/environments', params={'limit': 2, 'offset': 1})
    assert result.status_code == 200
    assert result.json()['total'] == 5 and len(result.json()['items']) == 2
    response = await client.get('/api/v1/environments/ENV-001')
    assert response.status_code == 200
    record = response.json()
    assert record['applicationId'] == 'APP-101' and record['releaseId'] == 'REL-301'
    assert (await client.get('/api/v1/applications/APP-101')).status_code == 200
    assert (await client.get('/api/v1/quality/releases/REL-301')).status_code == 200
    response = await client.get('/api/v1/environments', params={'applicationId': 'APP-103', 'readiness': 'Not Ready'})
    assert response.status_code == 200
    filtered = response.json()
    assert [item['id'] for item in filtered['items']] == ['ENV-003']
    response = await client.get('/api/v1/environments', params={'segment': 'unknown'})
    assert response.status_code == 200
    assert response.json()['total'] == 0
    for params in ({'limit': 101}, {'offset': -1}, {'readiness': 'Unknown'}):
        assert (await client.get('/api/v1/environments', params=params)).status_code == 422
    assert (await client.get('/api/v1/environments/missing')).status_code == 404
    assert await db.environments.count_documents({}) == 5


@pytest.mark.asyncio
async def test_reservation_conflicts_concurrency_boundaries_and_restart(api):
    """Allow adjacent windows and reject concurrent overlapping writes atomically."""
    client, db, settings = api
    path = '/api/v1/environments/ENV-001/reservations'
    body = {'actor': 'Demo', 'purpose': 'Regression', 'start': '2030-01-01T10:00:00Z', 'end': '2030-01-01T11:00:00Z'}
    first, second = await asyncio.gather(client.post(path, json=body), client.post(path, json=body))
    assert sorted([first.status_code, second.status_code]) == [201, 409]
    assert (await client.post(path, json={**body, 'start': body['end'], 'end': '2030-01-01T12:00:00Z'})).status_code == 201
    assert (await client.post(path, json={**body, 'start': '2030-01-01T10:30:00Z'})).status_code == 409
    assert (await client.post(path, json={**body, 'end': body['start']})).status_code == 422
    assert (await client.post('/api/v1/environments/missing/reservations', json=body)).status_code == 404
    assert (await client.post('/api/v1/environments/ENV-003/reservations', json=body)).status_code == 409
    assert len((await db.environments.find_one({'_id': 'ENV-001'}))['reservations']) == 2
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            response = await other.get('/api/v1/environments/ENV-001')
            assert response.status_code == 200
            stored = response.json()
            assert len(stored['reservations']) == 2
            assert stored['reservations'][0]['identity'] == 'Self-declared demo identity'


@pytest.mark.asyncio
async def test_assessment_validation_and_persistence(api):
    """Store a valid manual assessment and reject inconsistent or missing input."""
    client, db, settings = api
    path = '/api/v1/environments/ENV-003/readiness'
    payload = {'actor': 'Dana', 'availability': 'Available', 'health': 'Healthy', 'dataRefreshStatus': 'Ready', 'readiness': 'Ready', 'note': 'Manual check'}
    assert (await client.post(path, json={**payload, 'health': 'Down'})).status_code == 422
    assert (await client.post(path, json={**payload, 'extra': 1})).status_code == 422
    assert (await client.post('/api/v1/environments/missing/readiness', json=payload)).status_code == 404
    response = await client.post(path, json=payload)
    assert response.status_code == 200
    assert response.json()['readiness'] == 'Ready'
    stored = await db.environments.find_one({'_id': 'ENV-003'})
    assert stored['history'][0]['actor'] == 'Dana'
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            response = await other.get('/api/v1/environments/ENV-003')
            assert response.status_code == 200
            record = response.json()
            assert record['readiness'] == 'Ready' and record['history'][0]['note'] == 'Manual check'


@pytest.mark.asyncio
async def test_availability_filter_and_combined_pagination(api):
    """Count matching environments independently of the requested page."""
    client, _, _ = api
    cases = [
        ({'availability': 'Available'}, 4, ['ENV-001', 'ENV-002', 'ENV-004', 'ENV-005']),
        ({'availability': 'Unavailable'}, 1, ['ENV-003']),
        ({'availability': 'Maintenance'}, 0, []),
        ({'availability': 'Available', 'readiness': 'Ready'}, 4, ['ENV-001', 'ENV-002', 'ENV-004', 'ENV-005']),
        ({'availability': 'Unavailable', 'applicationId': 'APP-103', 'readiness': 'Not Ready'}, 1, ['ENV-003']),
        ({'availability': 'Available', 'readiness': 'Not Ready'}, 0, []),
    ]
    for filters, total, ids in cases:
        for offset in (0, 1, 10):
            response = await client.get('/api/v1/environments', params={**filters, 'limit': 1, 'offset': offset})
            assert response.status_code == 200
            page = response.json()
            assert page['total'] == total and page['limit'] == 1 and page['offset'] == offset
            assert [item['id'] for item in page['items']] == ids[offset:offset + 1]
    assert (await client.get('/api/v1/environments', params={'availability': 'Unknown'})).status_code == 422
