"""Exercise simulated user administration on a real isolated Mongo database."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.main import create_app
from app.repositories.platform import PlatformRepository
from app.schemas.platform import UserUpdate
from app.services.platform import PlatformError, PlatformService


@pytest_asyncio.fixture
async def context():
    """Start a seeded app and clean up its unique database only."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_admin_{uuid4().hex}'
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True))
    client = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as api:
                yield api, client[name], app
    finally:
        await client.drop_database(name)
        await client.close()


@pytest.mark.asyncio
async def test_user_update_persists_and_reseed_does_not_overwrite(context):
    """Return seeded records and persist simulated changes across startup."""
    api, db, app = context
    response = await api.get('/api/v1/platform/users?limit=100')
    assert response.status_code == 200
    page = response.json()
    assert page['total'] >= 25
    assert any(row['role'] == 'Vendor Partner' and row['vendor'] for row in page['items'])
    response = await api.patch('/api/v1/platform/users/USER-02', json={'role': 'Quality Engineer', 'status': 'Inactive'})
    assert response.status_code == 200
    assert response.json()['permissionLevel'] == 'Engineer'
    assert (await db.platform_users.find_one({'_id': 'USER-02'}))['status'] == 'Inactive'
    from app.core.seed import seed_profiles
    await seed_profiles(db)
    response = await api.get('/api/v1/platform/users/USER-02')
    assert response.status_code == 200
    assert response.json()['role'] == 'Quality Engineer'


@pytest.mark.asyncio
async def test_user_invalid_changes_and_missing_record(context):
    """Reject invalid roles, status and extra fields without changing records."""
    api, db, _ = context
    original = await db.platform_users.find_one({'_id': 'USER-02'})
    path = '/api/v1/platform/users/USER-02'
    for payload in ({'role': 'Unknown', 'status': 'Active'}, {'role': 'Quality Engineer', 'status': 'Deleted'}, {'role': {'$ne': ''}, 'status': 'Active'}, {'role': 'Quality Engineer', 'status': 'Active', 'extra': True}):
        assert (await api.patch(path, json=payload)).status_code == 422
    assert (await api.patch('/api/v1/platform/users/missing', json={'role': 'Quality Engineer', 'status': 'Active'})).status_code == 404
    assert await db.platform_users.find_one({'_id': 'USER-02'}) == original


@pytest.mark.asyncio
@pytest.mark.parametrize('payload', [
    {}, {'status': 'Active'}, {'role': 'Auditor'},
    {'role': None, 'status': 'Active'}, {'role': 'Auditor', 'status': None},
    {'role': 42, 'status': 'Active'}, {'role': ['Auditor'], 'status': 'Active'},
    {'role': 'Auditor', 'status': 42}, {'role': 'Auditor', 'status': {'$ne': ''}},
    {'role': '', 'status': 'Active'}, {'role': 'x' * 101, 'status': 'Active'},
])
async def test_user_update_rejects_missing_null_wrong_type_and_role_boundaries(context, payload):
    """Reject malformed updates before modifying the complete stored user."""
    api, db, _ = context
    before = await db.platform_users.find_one({'_id': 'USER-02'})
    response = await api.patch('/api/v1/platform/users/USER-02', json=payload)
    assert response.status_code == 422
    assert await db.platform_users.find_one({'_id': 'USER-02'}) == before


@pytest.mark.asyncio
async def test_user_update_role_100_characters_reaches_role_lookup(context):
    """A 100-character role passes length validation but must name a profile."""
    api, db, _ = context
    role = 'x' * 100
    before = await db.platform_users.find_one({'_id': 'USER-02'})
    response = await api.patch('/api/v1/platform/users/USER-02', json={'role': role, 'status': 'Active'})
    assert response.status_code == 422
    assert response.json()['detail'] == 'Unknown demo role'
    assert await db.platform_users.find_one({'_id': 'USER-02'}) == before
    await db.profiles.insert_one({'_id': role, 'access': 'Engineer'})
    response = await api.patch('/api/v1/platform/users/USER-02', json={'role': role, 'status': 'Inactive'})
    assert response.status_code == 200
    assert response.json()['role'] == role and response.json()['status'] == 'Inactive'
    after = await db.platform_users.find_one({'_id': 'USER-02'})
    assert after == {**before, 'role': role, 'status': 'Inactive', 'permissionLevel': 'Engineer'}


@pytest.mark.asyncio
async def test_service_role_validation_and_update(context):
    """Exercise service behavior against the same real repository."""
    _, db, _ = context
    service = PlatformService(PlatformRepository(db))
    result = await service.update_user('USER-03', UserUpdate(role='Auditor', status='Active'))
    assert result['permissionLevel'] == 'Auditor'
    with pytest.raises(PlatformError, match='Unknown demo role'):
        await service.update_user('USER-03', UserUpdate(role='missing', status='Active'))
    with pytest.raises(PlatformError, match='User not found'):
        await service.update_user('missing', UserUpdate(role='Auditor', status='Active'))
