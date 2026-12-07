"""Exercise simulated administration settings against an isolated MongoDB."""
import asyncio
import os
import socket
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed import seed_admin_settings
from app.main import create_app
from app.repositories.platform import PlatformRepository


@pytest_asyncio.fixture
async def context():
    """Start a seeded API using a unique database and remove only that database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_admin_settings_{uuid4().hex}'
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True))
    client = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as api:
                yield api, client[name]
    finally:
        await client.drop_database(name)
        await client.close()


@pytest.mark.asyncio
async def test_settings_save_history_reseed_and_health(context):
    """Retain saved settings and an atomic audit event after reseeding."""
    api, db = context
    response = await api.get('/api/v1/platform/admin/settings')
    assert response.status_code == 200
    catalog = response.json()
    assert catalog['total'] == 20
    assert len({item['category'] for item in catalog['items']}) == 11
    path = '/api/v1/platform/admin/settings/feature-flag'
    response = await api.patch(path, json={'value': 'Preview disabled', 'enabled': False, 'actor': 'Demo admin'})
    assert response.status_code == 200
    assert response.json()['enabled'] is False
    await seed_admin_settings(db)
    saved = await db.platform_settings.find_one({'_id': 'feature-flag'})
    assert saved['value'] == 'Preview disabled' and len(saved['history']) == 1
    response = await api.get('/api/v1/platform/admin/audit?limit=1&offset=0')
    assert response.status_code == 200
    audit = response.json()
    assert audit['total'] == 1
    assert audit['items'][0]['actor'] == 'Demo admin'
    assert audit['items'][0]['before']['enabled'] is True
    assert audit['items'][0]['after']['enabled'] is False
    response = await api.get('/api/v1/platform/admin/audit?limit=1&offset=1')
    assert response.status_code == 200
    assert response.json()['items'] == []
    response = await api.get('/api/v1/platform/admin/health')
    assert response.status_code == 200
    health = response.json()
    assert health['database'] == 'reachable' and health['settingsCount'] == 20
    assert health['integrations'] == 'simulated; not checked'


@pytest.mark.asyncio
async def test_validation_and_unknown_setting_leave_state_unchanged(context):
    """Reject malformed updates, bad permissions and invalid pagination."""
    api, db = context
    path = '/api/v1/platform/admin/settings/role-10'
    before = await db.platform_settings.find_one({'_id': 'role-10'})
    for payload in [
        {'value': 'View, Root', 'enabled': True, 'actor': 'Admin'},
        {'value': 'View, View', 'enabled': True, 'actor': 'Admin'},
        {'value': ' ', 'enabled': True, 'actor': 'Admin'},
        {'value': {'$ne': ''}, 'enabled': True, 'actor': 'Admin'},
        {'value': 'View', 'enabled': 'yes', 'actor': 'Admin'},
        {'value': 'View', 'enabled': True, 'actor': ' '},
        {'value': 'View', 'enabled': True, 'actor': 'Admin', 'extra': 1},
    ]:
        assert (await api.patch(path, json=payload)).status_code == 422
    assert (await api.patch('/api/v1/platform/admin/settings/missing', json={'value': 'View', 'enabled': True, 'actor': 'Admin'})).status_code == 404
    assert (await api.get('/api/v1/platform/admin/audit?limit=101')).status_code == 422
    assert await db.platform_settings.find_one({'_id': 'role-10'}) == before
    response = await api.get('/api/v1/platform/admin/audit')
    assert response.status_code == 200
    assert response.json()['total'] == 0
    response = await api.patch(path, json={'value': 'View, Export', 'enabled': True, 'actor': 'Admin'})
    assert response.status_code == 200 and response.json()['value'] == 'View, Export'


@pytest.mark.asyncio
@pytest.mark.parametrize('field', ['value', 'enabled', 'actor'])
@pytest.mark.parametrize('invalid', ['omitted', 'null', 'wrong_type'])
async def test_required_fields_rejected_without_writes(context, field, invalid):
    """Every required field rejects omission, null and a wrong JSON type."""
    api, db = context
    before = await db.platform_settings.find_one({'_id': 'feature-flag'})
    payload = {'value': 'Updated', 'enabled': False, 'actor': 'Admin'}
    if invalid == 'omitted':
        del payload[field]
    elif invalid == 'null':
        payload[field] = None
    else:
        payload[field] = {'unexpected': 'object'}
    response = await api.patch('/api/v1/platform/admin/settings/feature-flag', json=payload)
    assert response.status_code == 422
    assert await db.platform_settings.find_one({'_id': 'feature-flag'}) == before
    audit = await api.get('/api/v1/platform/admin/audit')
    assert audit.status_code == 200
    assert audit.json()['total'] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize('field,maximum', [('value', 500), ('actor', 100)])
@pytest.mark.parametrize('length_case', ['zero', 'maximum', 'over_maximum'])
async def test_setting_text_length_boundaries(context, field, maximum, length_case):
    """Accept exact maximum lengths and reject empty or one over maximum."""
    api, db = context
    before = await db.platform_settings.find_one({'_id': 'feature-flag'})
    length = {'zero': 0, 'maximum': maximum, 'over_maximum': maximum + 1}[length_case]
    payload = {'value': 'Updated', 'enabled': False, 'actor': 'Admin'}
    payload[field] = 'x' * length
    response = await api.patch('/api/v1/platform/admin/settings/feature-flag', json=payload)
    if length_case != 'maximum':
        assert response.status_code == 422
        assert await db.platform_settings.find_one({'_id': 'feature-flag'}) == before
    else:
        assert response.status_code == 200
        assert response.json()['value'] == payload['value']
        stored = await db.platform_settings.find_one({'_id': 'feature-flag'})
        assert stored['value'] == payload['value']
        assert stored['enabled'] is False
        assert len(stored['history']) == 1
        assert stored['history'][0]['actor'] == payload['actor']


@pytest.mark.asyncio
@pytest.mark.parametrize('enabled', [0, 1, 'true', 'false', 'yes', [], {}])
async def test_enabled_requires_json_boolean_without_writes(context, enabled):
    """Reject coercible and other non-boolean JSON values, preserving history."""
    api, db = context
    before = await db.platform_settings.find_one({'_id': 'feature-flag'})
    response = await api.patch('/api/v1/platform/admin/settings/feature-flag',
                               json={'value': 'Updated', 'enabled': enabled, 'actor': 'Admin'})
    assert response.status_code == 422
    assert await db.platform_settings.find_one({'_id': 'feature-flag'}) == before


@pytest.mark.asyncio
async def test_concurrent_setting_updates_conflict_atomically(context, monkeypatch):
    """Two requests read the same version; exactly one write and event win."""
    api, db = context
    before = await db.platform_settings.find_one({'_id': 'feature-flag'})
    original_setting = PlatformRepository.setting
    barrier = asyncio.Barrier(2)

    async def synchronized_setting(repository, record_id):
        current = await original_setting(repository, record_id)
        await asyncio.wait_for(barrier.wait(), timeout=5)
        return current

    monkeypatch.setattr(PlatformRepository, 'setting', synchronized_setting)
    path = '/api/v1/platform/admin/settings/feature-flag'
    payloads = [
        {'value': 'First update', 'enabled': False, 'actor': 'First admin'},
        {'value': 'Second update', 'enabled': False, 'actor': 'Second admin'},
    ]
    responses = await asyncio.wait_for(asyncio.gather(*(api.patch(path, json=p) for p in payloads)), timeout=10)
    assert sorted(response.status_code for response in responses) == [200, 409]
    winner = next(index for index, response in enumerate(responses) if response.status_code == 200)
    loser = responses[1 - winner]
    assert loser.json()['detail'] == 'Setting changed concurrently; reload and retry'
    assert responses[winner].json()['value'] == payloads[winner]['value']
    stored = await db.platform_settings.find_one({'_id': 'feature-flag'})
    assert stored['value'] == payloads[winner]['value']
    assert stored['enabled'] is False
    assert len(stored['history']) == len(before['history']) + 1
    event = stored['history'][-1]
    assert event['actor'] == payloads[winner]['actor']
    assert event['before'] == {'value': before['value'], 'enabled': before['enabled']}
    assert event['after'] == {'value': payloads[winner]['value'], 'enabled': False}
    audit = await api.get('/api/v1/platform/admin/audit')
    assert audit.status_code == 200
    assert audit.json()['total'] == 1
    assert audit.json()['items'] == [event]


@pytest.mark.asyncio
async def test_admin_health_reports_unavailable_mongodb(context):
    """Report unreachable when a real Mongo client cannot connect."""
    api, db = context
    app = api._transport.app
    with socket.socket() as reserved:
        reserved.bind(('127.0.0.1', 0))
        port = reserved.getsockname()[1]
        unavailable = AsyncMongoClient(f'mongodb://127.0.0.1:{port}', serverSelectionTimeoutMS=200)
        try:
            app.state.database = unavailable[db.name]
            response = await api.get('/api/v1/platform/admin/health')
            assert response.status_code == 200
            assert response.json() == {
                'api': 'reachable', 'database': 'unreachable', 'settingsCount': None,
                'usersCount': None, 'integrations': 'simulated; not checked',
                'scheduler': 'simulated; no worker', 'notifications': 'simulated; no delivery',
            }
        finally:
            app.state.database = db
            await unavailable.close()
