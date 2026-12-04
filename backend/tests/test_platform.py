"""Exercise platform HTTP endpoints against isolated real MongoDB."""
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
    """Start a seeded isolated database and remove it after testing."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_platform_{uuid4().hex}'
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
async def test_seed_collections_links_and_bounds(api):
    client, db, _ = api
    kinds = ['agents', 'activity', 'reviews', 'policies', 'nodes', 'edges', 'test-data', 'integrations', 'users', 'insights']
    for kind in kinds:
        page = await client.get(f'/api/v1/platform/{kind}', params={'limit': 2, 'offset': 0})
        assert page.status_code == 200 and page.json()['items'] and page.json()['total'] >= len(page.json()['items'])
        item = page.json()['items'][0]
        assert (await client.get(f'/api/v1/platform/{kind}/{item["id"]}')).json() == item
        for params in ({'limit': 0}, {'limit': 101}, {'offset': -1}):
            assert (await client.get(f'/api/v1/platform/{kind}', params=params)).status_code == 422
    agents = (await client.get('/api/v1/platform/agents?limit=100')).json()
    assert agents['total'] == 8
    assert 'Critic Agent' in [row['name'] for row in agents['items']]
    nodes = (await client.get('/api/v1/platform/nodes?limit=100')).json()['items']
    edges = (await client.get('/api/v1/platform/edges?limit=100')).json()['items']
    ids = {row['id'] for row in nodes}
    assert all(edge['sourceId'] in ids and edge['targetId'] in ids for edge in edges)
    for node in nodes:
        assert await db.applications.find_one({'_id': node['applicationId']})
        if node.get('suiteId'):
            suite = await db.test_suites.find_one({'_id': node['suiteId']})
            assert suite['applicationId'] == node['applicationId']
    assert (await client.get('/api/v1/platform/unknown')).status_code == 404
    assert (await client.get('/api/v1/platform/agents/missing')).status_code == 404


@pytest.mark.asyncio
async def test_review_persistence_requery_restart_and_validation(api):
    client, db, settings = api
    url = '/api/v1/platform/reviews/REV-01/decision'
    for payload in ({'decision': 'Wrong', 'actor': 'Dana', 'reason': 'reviewed'}, {'decision': 'Approved', 'actor': ' ', 'reason': 'reviewed'}, {'decision': 'Approved', 'actor': 'Dana', 'reason': '  x '}, {'decision': 'Approved', 'actor': 'Dana', 'reason': 'reviewed', 'extra': 1}):
        assert (await client.post(url, json=payload)).status_code == 422
    payload = {'decision': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed sample evidence'}
    assert (await client.post('/api/v1/platform/reviews/missing/decision', json=payload)).status_code == 404
    await db.platform_reviews.update_one({'_id': 'REV-02'}, {'$set': {'applicationId': 'missing'}})
    assert (await client.post('/api/v1/platform/reviews/REV-02/decision', json=payload)).status_code == 404
    assert (await db.platform_reviews.find_one({'_id': 'REV-02'}))['history'] == []
    result = await client.post(url, json=payload)
    assert result.status_code == 200 and result.json()['status'] == 'Approved'
    stored = await db.platform_reviews.find_one({'_id': 'REV-01'})
    assert stored['history'][0]['reason'] == payload['reason']
    assert (await client.post(url, json=payload)).status_code == 409
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            reread = (await other.get('/api/v1/platform/reviews/REV-01')).json()
            assert reread['status'] == 'Approved' and reread['history'] == stored['history']
            assert (await other.get('/api/v1/platform/agents')).json()['total'] == 8
