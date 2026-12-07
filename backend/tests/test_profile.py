"""Exercise demo profiles against an isolated real Mongo database."""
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
    """Create a seeded database and clean up only its unique test name."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_profile_test_{uuid4().hex}'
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
async def test_seed_save_persona_isolation_and_restart(api):
    """Persist settings independently across personas and application restart."""
    client, db, settings = api
    assert await db.profiles.count_documents({}) == 25
    first = (await client.get('/api/v1/profiles/Executive Leadership')).json()
    second = (await client.get('/api/v1/profiles/Quality Engineer')).json()
    assert first['role'] == 'Executive Leadership' and first['access'] == 'Executive'
    assert second['role'] == 'Quality Engineer' and second['access'] == 'Engineer'
    prefs = {**first['preferences'], 'savedFilters': ['High risk'], 'favoriteApplications': ['APP-102'], 'favoriteSegments': ['Growth'], 'notifications': 'off', 'dashboard': 'compact', 'assistant': 'hide', 'landingPage': '/applications'}
    response = await client.put('/api/v1/profiles/Executive Leadership/preferences', json=prefs)
    assert response.status_code == 200 and response.json()['preferences'] == prefs
    assert (await client.get('/api/v1/profiles/Quality Engineer')).json()['preferences'] == second['preferences']
    assert (await db.profiles.find_one({'_id': 'Executive Leadership'}))['preferences'] == prefs
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            assert (await other.get('/api/v1/profiles/Executive Leadership')).json()['preferences'] == prefs


@pytest.mark.asyncio
async def test_invalid_preferences_and_unknown_persona_do_not_write(api):
    """Reject invalid references, operators, unknown fields and missing profiles."""
    client, db, _ = api
    path = '/api/v1/profiles/Executive Leadership/preferences'
    original = (await client.get('/api/v1/profiles/Executive Leadership')).json()['preferences']
    assert (await client.get('/api/v1/profiles/unknown')).status_code == 404
    assert (await client.put('/api/v1/profiles/unknown/preferences', json=original)).status_code == 404
    for changes in ({'favoriteApplications': ['missing']}, {'favoriteSegments': ['missing']}, {'landingPage': 'https://example.com'}, {'savedFilters': [{'$ne': ''}]}, {'notifications': 'email'}, {'extra': True}, {'favoriteSegments': ['Growth', 'Growth']}, {'savedFilters': [' ']}):
        assert (await client.put(path, json={**original, **changes})).status_code == 422
    assert (await db.profiles.find_one({'_id': 'Executive Leadership'}))['preferences'] == original
