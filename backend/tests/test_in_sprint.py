"""Exercise fictional sprint aggregation over the real MongoDB HTTP boundary."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed_in_sprint import seed_in_sprint
from app.main import create_app


@pytest_asyncio.fixture
async def api():
    """Create an isolated Mongo database with the application's seeded history."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_sprint_{uuid4().hex}'
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True))
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=3000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                yield client, cleanup[name]
    finally:
        await cleanup.drop_database(name)
        await cleanup.close()


@pytest.mark.asyncio
async def test_filtered_metrics_unique_tests_and_real_linkage(api):
    client, db = api
    response = await client.get('/api/v1/testing/in-sprint', params={'portfolio': 'Insurance', 'project': 'Claims Hub', 'squad': 'Claims quality', 'sprint': 'Sprint 25'})
    assert response.status_code == 200
    result = response.json()
    assert result['storyMetrics'] == {'stories': 5, 'tickets': 7, 'onlyAutomated': 2, 'withoutTest': 1, 'manual': 1, 'other': 1}
    assert result['testCategories'] == {'Automated': 2, 'Manual': 1, 'Not Required': 1, 'Not Feasible': 1}
    assert result['defects']['totals'] == {'squads': 1, 'total': 2, 'open': 1, 'closed': 1, 'withoutAcher': 1}
    assert [row['pi'] for row in result['trends']] == [f'PI-{i:02}' for i in range(2, 8)]
    assert result['trends'][-1]['automationInSprint'] == 12
    snapshot = await db.sprint_snapshots.find_one({'_id': 'SPRINT-0-25'})
    assert await db.applications.find_one({'_id': snapshot['applicationId']})
    assert await db.test_assets.find_one({'_id': snapshot['stories'][0]['tests'][0]['id'], 'requirement': snapshot['stories'][0]['id']})
    # Shared test references must count once even across matching stories.
    await db.sprint_snapshots.update_one({'_id': snapshot['_id']}, {'$push': {'stories.2.tests': snapshot['stories'][0]['tests'][0]}})
    updated = (await client.get('/api/v1/testing/in-sprint', params={'squad': 'Claims quality', 'sprint': 'Sprint 25'})).json()
    assert updated['testCategories']['Automated'] == 2
    await seed_in_sprint(db)
    assert await db.sprint_snapshots.count_documents({}) == 12
    assert len((await db.sprint_snapshots.find_one({'_id': snapshot['_id']}))['stories'][2]['tests']) == 2


@pytest.mark.asyncio
async def test_pagination_empty_filters_and_validation(api):
    client, _ = api
    base = '/api/v1/testing/in-sprint'
    first = (await client.get(base, params={'sprint': 'Sprint 25', 'limit': 2})).json()
    second = (await client.get(base, params={'sprint': 'Sprint 25', 'limit': 2, 'offset': 2})).json()
    assert first['defects']['totals']['squads'] == 6
    assert first['defects']['totals'] == second['defects']['totals']
    assert {x['squad'] for x in first['defects']['items']}.isdisjoint({x['squad'] for x in second['defects']['items']})
    empty = (await client.get(base, params={'portfolio': 'Does not exist'})).json()
    assert empty['storyMetrics']['stories'] == 0 and empty['trends'] == []
    assert empty['defects']['items'] == [] and empty['defects']['totals']['total'] == 0
    for params in ({'limit': 0}, {'limit': 101}, {'offset': -1}, {'offset': 100001}, {'squad': 'x' * 81}):
        assert (await client.get(base, params=params)).status_code == 422
