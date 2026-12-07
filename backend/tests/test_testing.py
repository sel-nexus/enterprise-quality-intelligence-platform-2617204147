"""Exercise testing HTTP routes against an isolated real Mongo database."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.main import create_app
from app.repositories.testing import TestingRepository as Repository
from app.schemas.testing import SuiteInput
from app.services.testing import TestingError as DomainError, TestingService as Service


@pytest_asyncio.fixture
async def api():
    """Start a seeded isolated database and remove it after each case."""
    uri = os.getenv("TEST_MONGODB_URI", "mongodb://127.0.0.1:27017")
    name = f"eqip_testing_{uuid4().hex}"
    settings = Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True)
    app = create_app(settings)
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                yield client, cleanup[name], settings
    finally:
        await cleanup.drop_database(name)
        await cleanup.close()


def schedule():
    """Return an editable linked schedule."""
    return {"name": "Nightly", "applicationId": "APP-101", "suiteId": "SUITE-201", "environment": "QA", "frequency": "Daily", "time": "08:30", "timezone": "America/New_York", "owner": "Dana"}


def asset():
    """Return an editable linked test asset."""
    return {"name": "New coverage", "applicationId": "APP-101", "suiteId": "SUITE-201", "type": "API", "automation": "Automated", "owner": "Dana", "priority": "High", "requirement": "STORY-100"}


@pytest.mark.asyncio
async def test_suite_creation_validates_and_persists(api):
    client, db, _ = api
    payload = {'name': ' API suite ', 'applicationId': 'APP-101', 'owner': 'Dana',
               'frequency': 'Weekly', 'environment': 'QA', 'data': 'Masked', 'release': 'Not linked'}
    before = await db.test_suites.count_documents({})
    for changes in ({'name': ' '}, {'applicationId': ''}, {'applicationId': {'$ne': ''}},
                    {'frequency': 'Yearly'}, {'unknown': 'value'}):
        assert (await client.post('/api/v1/testing/suites', json={**payload, **changes})).status_code == 422
    missing_field = {key: value for key, value in payload.items() if key != 'applicationId'}
    assert (await client.post('/api/v1/testing/suites', json=missing_field)).status_code == 422
    missing = await client.post('/api/v1/testing/suites', json={**payload, 'applicationId': 'APP-MISSING'})
    assert missing.status_code == 404 and missing.json()['detail'] == 'Application not found'
    assert await db.test_suites.count_documents({}) == before
    response = await client.post('/api/v1/testing/suites', json=payload)
    assert response.status_code == 201
    record = response.json()
    assert record['name'] == 'API suite' and record['approval'] == 'Draft'
    assert (await db.test_suites.find_one({'_id': record['id']}))['applicationId'] == 'APP-101'
    reread = await client.get(f"/api/v1/testing/test-suites/{record['id']}")
    assert reread.status_code == 200
    assert reread.json() == record


@pytest.mark.asyncio
async def test_suite_service_rejects_missing_application_without_insert(api):
    _, db, _ = api
    service = Service(Repository(db))
    payload = SuiteInput(name='Service suite', applicationId='APP-MISSING', owner='Dana',
                         frequency='Daily', environment='QA', data='Masked', release='Not linked')
    before = await db.test_suites.count_documents({})
    with pytest.raises(DomainError, match='Application not found') as error:
        await service.create_suite(payload)
    assert error.value.status == 404
    assert await db.test_suites.count_documents({}) == before
    saved = await service.create_suite(payload.model_copy(update={'applicationId': 'APP-101'}))
    assert saved['applicationId'] == 'APP-101' and saved['approval'] == 'Draft'
    assert (await db.test_suites.find_one({'_id': saved['id']}))['name'] == 'Service suite'


@pytest.mark.asyncio
async def test_lists_detail_filters_and_validation(api):
    client, db, _ = api
    for kind, total in [("test-assets", 1190), ("test-suites", 200), ("executions", 1175), ("schedules", 1)]:
        response = await client.get(f"/api/v1/testing/{kind}", params={"limit": 2, "offset": 0})
        assert response.status_code == 200 and response.json()["total"] == total
        assert len(response.json()["items"]) == min(2, total)
        assert (await client.get(f"/api/v1/testing/{kind}", params={"limit": 101})).status_code == 422
        assert (await client.get(f"/api/v1/testing/{kind}/missing")).status_code == 404
    response = await client.get('/api/v1/testing/test-assets', params={"applicationId": "APP-101", "suiteId": "SUITE-201"})
    assert response.status_code == 200
    assert response.json()["total"] == 4
    response = await client.get('/api/v1/testing/test-suites/SUITE-201')
    assert response.status_code == 200
    assert response.json()["name"] == "Claims regression suite"
    response = await client.get('/api/v1/testing/executions/EX-501')
    assert response.status_code == 200
    assert response.json()["suiteId"] == "SUITE-201"
    response = await client.get('/api/v1/testing/schedules/SCH-1')
    assert response.status_code == 200
    assert response.json()["status"] == "Active"
    assert (await client.get('/api/v1/testing/unknown')).status_code == 422
    assert await db.test_assets.count_documents({}) == 1190


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,collection', [('defects', 'defects'), ('unit-results', 'unit_results')])
async def test_inventory_filters_and_pages_use_actual_application_segment(api, kind, collection):
    client, db, _ = api
    await db.applications.insert_many([
        {'_id': 'ZZ-APP-LATE', 'name_key': 'zz late', 'segment': 'Insurance'},
        {'_id': 'ZZ-APP-OTHER', 'name_key': 'zz other', 'segment': 'CenterWell'},
    ])
    await db[collection].insert_many([
        {'_id': f'ZZ-{i:03}', 'applicationId': 'ZZ-APP-LATE', 'status': 'Open', 'title': 'Needle [literal]', 'details': 'example'}
        for i in range(105)
    ] + [{'_id': 'ZZ-OTHER', 'applicationId': 'ZZ-APP-OTHER', 'status': 'Open', 'title': 'Needle [literal]'}])
    base = f'/api/v1/testing/{kind}'
    filters = {'search': '[literal]', 'status': 'Open', 'segment': 'Insurance', 'limit': 100}
    first = (await client.get(base, params=filters)).json()
    second = (await client.get(base, params={**filters, 'offset': 100})).json()
    assert first['total'] == second['total'] == 105
    assert len(first['items']) == 100 and len(second['items']) == 5
    assert second['items'][0]['id'] == 'ZZ-100'
    assert (await client.get(base, params={**filters, 'applicationId': 'ZZ-APP-OTHER'})).json()['total'] == 0
    assert (await client.get(base, params={**filters, 'status': 'Closed'})).json()['total'] == 0
    assert (await client.get(base, params={**filters, 'search': '[missing]'})).json()['total'] == 0
    assert (await client.get(base, params={'search': 'x' * 121})).status_code == 422
    assert (await client.get(base, params={'limit': 101})).status_code == 422
    detail = await client.get(f'{base}/ZZ-104')
    assert detail.status_code == 200 and detail.json()['applicationId'] == 'ZZ-APP-LATE'


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,total', [('test-assets', 1190), ('executions', 1175)])
async def test_large_seed_pages_and_generated_links(api, kind, total):
    client, db, _ = api
    pages = [await client.get(f'/api/v1/testing/{kind}', params={'limit': 100, 'offset': offset})
             for offset in range(0, total, 100)]
    assert all(page.status_code == 200 and page.json()['total'] == total for page in pages)
    assert [page.json()['offset'] for page in pages] == list(range(0, total, 100))
    items = [item for page in pages for item in page.json()['items']]
    ids = [item['id'] for item in items]
    assert len(ids) == len(set(ids)) == total and ids == sorted(ids)
    tail = await client.get(f'/api/v1/testing/{kind}', params={'limit': 100, 'offset': total})
    assert tail.status_code == 200
    assert tail.json() == {'items': [], 'total': total, 'limit': 100, 'offset': total}
    filtered = await client.get(f'/api/v1/testing/{kind}', params={'applicationId': 'APP-1000', 'suiteId': 'SUITE-1000'})
    assert filtered.status_code == 200 and filtered.json()['total'] == 6
    assert all(item['applicationId'] == 'APP-1000' and item['suiteId'] == 'SUITE-1000'
               for item in filtered.json()['items'])
    assert (await db.test_suites.find_one({'_id': 'SUITE-1000'}))['applicationId'] == 'APP-1000'


@pytest.mark.asyncio
async def test_schedule_lifecycle_and_invalid_writes(api):
    client, db, _ = api
    base = '/api/v1/testing/schedules'
    for changes in ({"name": " "}, {"frequency": "Yearly"}, {"time": "99:00"}, {"timezone": "Bad/Zone"}, {"suiteId": "SUITE-202"}, {"unknown": "x"}):
        assert (await client.post(base, json={**schedule(), **changes})).status_code == 422
    assert await db.schedules.count_documents({}) == 1
    response = await client.post(base, json=schedule())
    assert response.status_code == 201
    record_id = response.json()["id"]
    for action, status in [("pause", "Paused"), ("resume", "Active"), ("disable", "Disabled")]:
        response = await client.post(f'{base}/{record_id}/{action}')
        assert response.status_code == 200
        assert response.json()["status"] == status
        assert (await db.schedules.find_one({"_id": record_id}))["status"] == status
    response = await client.put(f'{base}/{record_id}', json={**schedule(), "name": "Revised"})
    assert response.status_code == 200
    assert response.json()["name"] == "Revised"
    stored = await db.schedules.find_one({'_id': record_id})
    assert stored['name'] == 'Revised' and stored['status'] == 'Disabled'
    assert (await client.put(f'{base}/missing', json=schedule())).status_code == 404
    assert await db.schedules.find_one({'_id': record_id}) == stored
    assert (await client.post(f'{base}/missing/pause')).status_code == 404
    assert await db.schedules.find_one({'_id': record_id}) == stored
    assert (await client.post(f'{base}/{record_id}/unknown')).status_code == 422
    assert await db.schedules.find_one({'_id': record_id}) == stored
    assert (await client.put(f'{base}/{record_id}', json={**schedule(), 'suiteId': 'SUITE-202'})).status_code == 422
    assert await db.schedules.find_one({'_id': record_id}) == stored
    assert (await client.delete(f'{base}/{record_id}')).status_code == 204
    assert await db.schedules.find_one({'_id': record_id}) is None
    assert (await client.delete(f'{base}/{record_id}')).status_code == 404


@pytest.mark.asyncio
async def test_asset_lifecycle_and_conflicts(api):
    client, db, _ = api
    base = '/api/v1/testing/test-assets'
    assert (await client.post(base, json={**asset(), "suiteId": "SUITE-202"})).status_code == 422
    assert (await client.post(base, json={**asset(), "automation": "wrong"})).status_code == 422
    created = await client.post(base, json=asset())
    assert created.status_code == 201 and created.json()["approval"] == "Draft"
    record_id = created.json()["id"]
    assert (await client.post(base, json={**asset(), "name": " NEW COVERAGE "})).status_code == 409
    response = await client.post(f'{base}/{record_id}/approve')
    assert response.status_code == 200
    assert response.json()["approval"] == "Approved"
    response = await client.put(f'{base}/{record_id}', json={**asset(), "owner": "Robin"})
    assert response.status_code == 200
    assert response.json()["approval"] == "Draft"
    clone = await client.post(f'{base}/{record_id}/clone')
    assert clone.status_code == 200 and clone.json()["id"] != record_id
    response = await client.post(f'{base}/{record_id}/retire')
    assert response.status_code == 200
    assert response.json()["status"] == "Retired"
    assert (await client.put(f'{base}/{record_id}', json=asset())).status_code == 409
    assert (await client.post(f'{base}/{record_id}/approve')).status_code == 409
    assert (await client.post(f'{base}/missing/clone')).status_code == 404
    assert (await db.test_assets.find_one({"_id": record_id}))["owner"] == "Robin"


@pytest.mark.asyncio
async def test_persistence_and_idempotent_seed_across_lifespans(api):
    client, db, settings = api
    response = await client.post('/api/v1/testing/schedules', json=schedule())
    assert response.status_code == 201
    saved = response.json()
    assert (await client.post(f"/api/v1/testing/schedules/{saved['id']}/pause")).status_code == 200
    assert (await client.post('/api/v1/testing/test-assets/TC-1000/retire')).status_code == 200
    assert (await client.delete('/api/v1/testing/schedules/SCH-1')).status_code == 204
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url="http://test") as other:
            response = await other.get(f"/api/v1/testing/schedules/{saved['id']}")
            assert response.status_code == 200
            assert response.json()["status"] == "Paused"
            response = await other.get('/api/v1/testing/test-assets/TC-1000')
            assert response.status_code == 200
            assert response.json()["status"] == "Retired"
            response = await other.get('/api/v1/testing/test-assets')
            assert response.status_code == 200
            assert response.json()["total"] == 1190
            assert (await other.get('/api/v1/testing/schedules/SCH-1')).status_code == 404
    assert await db.schedules.count_documents({}) == 1


@pytest.mark.asyncio
async def test_execution_results_history_filters_and_seed_persistence(api):
    client, db, settings = api
    base = '/api/v1/testing/executions/EX-505'
    response = await client.get(f'{base}/results', params={'status': 'FAILED', 'analysis': 'Root-caused', 'search': 'role'})
    assert response.status_code == 200
    result = response.json()
    assert result['total'] == 1 and result['counts'] == {'PASSED': 3, 'FAILED': 1}
    row = result['items'][0]
    assert (row['executionId'], row['suiteId'], row['applicationId'], row['testKey']) == ('EX-505', 'SUITE-205', 'APP-105', 'TC-1019')
    assert row['errorDescription'] == 'Expected role was rejected'
    assert row['evidence'][0]['reference'] == 'LOG-5-4' and row['source'].startswith('Simulated')
    assert (await db.execution_results.find_one({'_id': row['id']}))['status'] == 'FAILED'
    assert (await client.get(f'{base}/results', params={'search': '[.*]'})).json()['total'] == 0
    assert (await client.get(f'{base}/results', params={'status': 'ERROR'})).json()['items'] == []
    assert (await client.get(f'{base}/results', params={'status': 'bad'})).status_code == 422
    assert (await client.get(f'{base}/results', params={'limit': 101})).status_code == 422
    assert (await client.get(f'{base}/results', params={'offset': -1})).status_code == 422
    assert (await client.get('/api/v1/testing/executions/missing/results')).status_code == 404
    first = (await client.get(f'{base}/builds', params={'limit': 10})).json()
    last = (await client.get(f'{base}/builds', params={'limit': 10, 'offset': 20})).json()
    assert first['total'] == last['total'] == 24 and len(last['items']) == 4
    assert first['items'][0]['sequence'] == 0 and not first['items'][7]['available']
    assert first['items'][7]['passed'] is None
    assert all(item['executionId'] == 'EX-505' and item['suiteId'] == 'SUITE-205' for item in first['items'])
    assert (await client.get(f'{base}/builds', params={'limit': 0})).status_code == 422
    assert (await client.get('/api/v1/testing/executions/missing/builds')).status_code == 404
    empty = (await client.get('/api/v1/testing/executions/EX-100000/results')).json()
    assert empty['items'] == [] and empty['counts'] == {}
    await db.execution_results.update_one({'_id': row['id']}, {'$set': {'analysis': 'In Progress'}})
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            after = (await other.get(f'{base}/results', params={'status': 'FAILED'})).json()
            assert after['items'][0]['analysis'] == 'In Progress'
            assert (await other.get(f'{base}/builds')).json()['total'] == 24
    assert await db.execution_results.count_documents({'executionId': 'EX-505'}) == 4
