"""Test reporting against an isolated real MongoDB database."""
import os
from uuid import uuid4
import httpx
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed import seed_adoption
from app.main import create_app
from app.repositories.reporting import ReportingRepository
from app.services.reporting import ReportingService


@pytest_asyncio.fixture
async def api():
    """Start a seeded app and clean up its uniquely named database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_reporting_{uuid4().hex}'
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
async def test_snapshots_are_paged_linked_and_contain_all_measures(api):
    """Return persisted sample values linked to existing applications."""
    client, db = api
    first_response = await client.get('/api/v1/reports/adoption', params={'limit': 2})
    second_response = await client.get('/api/v1/reports/adoption', params={'limit': 2, 'offset': 2})
    assert first_response.status_code == second_response.status_code == 200
    first = first_response.json()
    second = second_response.json()
    assert first['total'] == second['total'] == 5
    assert len(first['items']) == len(second['items']) == 2
    assert not {x['id'] for x in first['items']} & {x['id'] for x in second['items']}
    item = first['items'][0]
    assert len(item['measures']) == 19
    assert item['measures'][0] == {'label': 'Active Users', 'value': '124 users'}
    assert 'not measured' in item['source']
    app = await client.get(f"/api/v1/applications/{item['applicationId']}")
    assert app.status_code == 200
    assert app.json()['name'] == item['application']
    assert await db.adoption_snapshots.count_documents({}) == 5
    tail = await client.get('/api/v1/reports/adoption', params={'offset': 99})
    assert tail.status_code == 200
    assert tail.json()['items'] == []


@pytest.mark.asyncio
async def test_filtering_and_insert_only_seed(api):
    """Filter by linked scope and preserve changed snapshots on reseed."""
    client, db = api
    response = await client.get('/api/v1/reports/adoption', params={'segment': 'Insurance', 'applicationId': 'APP-101'})
    assert response.status_code == 200
    assert response.json()['total'] == 1
    empty = await ReportingService(ReportingRepository(db)).list('APP-101', 'Growth', 10, 0)
    assert empty.total == 0 and empty.items == []
    await db.adoption_snapshots.update_one({'_id': 'ADOPT-01'}, {'$set': {'period': 'Preserved'}})
    await seed_adoption(db)
    reseeded = await client.get('/api/v1/reports/adoption')
    assert reseeded.status_code == 200
    assert reseeded.json()['items'][0]['period'] == 'Preserved'
    assert await db.adoption_snapshots.count_documents({}) == 5


@pytest.mark.asyncio
@pytest.mark.parametrize('params', [{'limit': 0}, {'limit': 101}, {'offset': -1}, {'offset': 2147483648},
                                   {'segment': 'Other'}, {'applicationId': '{"$ne":""}'}, {'applicationId': ''}])
async def test_invalid_filters_and_bounds_are_rejected(api, params):
    """Reject invalid query values and operator-shaped input."""
    client, _ = api
    assert (await client.get('/api/v1/reports/adoption', params=params)).status_code == 422


@pytest.mark.asyncio
async def test_catalog_and_all_report_domains_use_stored_records(api):
    """Each named report returns fields from its real persisted source."""
    client, db = api
    catalog_response = await client.get('/api/v1/reports/catalog')
    assert catalog_response.status_code == 200
    catalog = catalog_response.json()
    expected = {'executive', 'segment', 'application', 'release', 'test-repository', 'execution', 'automation', 'defect', 'governance', 'post-deployment', 'adoption', 'ai-impact', 'demand', 'capacity'}
    assert {entry['key'] for entry in catalog} == expected
    for key in expected:
        response = await client.get(f'/api/v1/reports/view/{key}', params={'limit': 2})
        assert response.status_code == 200, (key, response.text)
        body = response.json()
        assert body['report']['key'] == key
        assert 0 < len(body['items']) <= 2 and body['total'] >= len(body['items'])
        assert set(body['items'][0]) == {column['key'] for column in body['report']['columns']}
    defect_response = await client.get('/api/v1/reports/view/defect')
    assert defect_response.status_code == 200
    defect = defect_response.json()['items'][0]
    release = await db.releases.find_one({'_id': defect['id']})
    assert defect['defects'] == release['defects']
    assert defect['openDefects'] == release['openDefects']
    impact_response = await client.get('/api/v1/reports/view/ai-impact')
    assert impact_response.status_code == 200
    impact = impact_response.json()['items'][0]
    assert impact['measures'] and all(item['label'].startswith('AI ') for item in impact['measures'])
    post_response = await client.get('/api/v1/reports/view/post-deployment')
    assert post_response.status_code == 200
    post = post_response.json()['items'][0]
    assert post['postDeployment.productionHealth'] == release['postDeployment']['productionHealth']


@pytest.mark.asyncio
async def test_reports_filter_page_and_reflect_database_updates(api):
    """Filtering and pages reflect changes to underlying application data."""
    client, db = api
    await db.test_assets.update_one({'_id': 'TC-1000'}, {'$set': {'automation': 'Manual'}})
    response = await client.get('/api/v1/reports/view/automation', params={'applicationId': 'APP-101', 'automation': 'Manual', 'limit': 2})
    assert response.status_code == 200
    body = response.json()
    assert body['total'] == 3
    assert {row['id'] for row in body['items']} == {'TC-1000', 'TC-1002'}
    next_response = await client.get('/api/v1/reports/view/automation', params={'applicationId': 'APP-101', 'automation': 'Manual', 'limit': 2, 'offset': 2})
    assert next_response.status_code == 200
    next_page = next_response.json()
    assert [row['id'] for row in next_page['items']] == ['TC-1003']
    empty_response = await client.get('/api/v1/reports/view/release', params={'applicationId': 'APP-101', 'segment': 'Growth'})
    assert empty_response.status_code == 200
    empty = empty_response.json()
    assert empty['items'] == [] and empty['total'] == 0
    capacity_response = await client.get('/api/v1/reports/view/capacity', params={'segment': 'Insurance', 'limit': 2})
    assert capacity_response.status_code == 200
    capacity = capacity_response.json()
    assert capacity['total'] == 12 and all(row['portfolio'] == 'Insurance' for row in capacity['items'])


@pytest.mark.asyncio
@pytest.mark.parametrize('path,params,status', [
    ('unknown', {}, 404), ('release', {'limit': 101}, 422), ('release', {'offset': -1}, 422),
    ('release', {'segment': 'Invalid'}, 422), ('release', {'applicationId': '{"$ne":""}'}, 422),
    ('release', {'automation': 'Manual'}, 422), ('release', {'collection': 'profiles'}, 422),
    ('execution', {'status': '{"$ne":""}'}, 422),
])
async def test_report_rejects_unknown_and_invalid_queries(api, path, params, status):
    """Reject collection injection, unsupported filters and invalid bounds."""
    client, db = api
    before = {name: await db[name].find({}).sort('_id', 1).to_list(None)
              for name in ('releases', 'test_executions', 'adoption_snapshots')}
    assert (await client.get(f'/api/v1/reports/view/{path}', params=params)).status_code == status
    assert {name: await db[name].find({}).sort('_id', 1).to_list(None) for name in before} == before


@pytest.mark.asyncio
@pytest.mark.parametrize('path', ['/api/v1/reports/adoption', '/api/v1/reports/view/adoption'])
@pytest.mark.parametrize('application_id,expected', [
    ('APP-1', 200), ('APP-101', 200), ('APP-' + '9' * 60, 200),
    ('APP-' + 'a' * 32, 200), ('APP-', 422), ('', 422),
    ('APP-' + '9' * 61, 422), ('APP-' + 'a' * 31, 422),
    ('APP-' + 'a' * 33, 422), ('APP-' + 'g' * 32, 422),
    ('APP-101\n', 422), ('APP-101 extra', 422), ('{"$ne":""}', 422),
])
async def test_application_id_format_and_length_boundaries(api, path, application_id, expected):
    """Accept numeric seed IDs or generated hex IDs, rejecting malformed input."""
    client, db = api
    before = await db.adoption_snapshots.find({}).sort('_id', 1).to_list(None)
    response = await client.get(path, params={'applicationId': application_id})
    assert response.status_code == expected
    if expected == 200:
        assert response.json()['total'] == (1 if application_id == 'APP-101' else 0)
    else:
        assert await db.adoption_snapshots.find({}).sort('_id', 1).to_list(None) == before


@pytest.mark.asyncio
async def test_status_filter_alone_combined_and_omitted(api):
    """Filter stored executions and demand by exact status and application."""
    client, db = api
    for path, params, expected_ids in [
        ('execution', {'status': 'Passed', 'applicationId': 'APP-101'}, {'EX-501'}),
        ('execution', {'status': 'Failed', 'applicationId': 'APP-101'}, set()),
    ]:
        response = await client.get(f'/api/v1/reports/view/{path}', params=params)
        assert response.status_code == 200
        assert {item['id'] for item in response.json()['items']} == expected_ids
        assert response.json()['total'] == len(expected_ids)
    expected_passed = await db.test_executions.find({'status': 'Passed'}).sort('_id', 1).limit(10).to_list(None)
    passed = await client.get('/api/v1/reports/view/execution', params={'status': 'Passed'})
    assert passed.status_code == 200
    assert [item['id'] for item in passed.json()['items']] == [item['_id'] for item in expected_passed]
    assert passed.json()['total'] == await db.test_executions.count_documents({'status': 'Passed'})
    assert all(item['status'] == 'Passed' for item in passed.json()['items'])
    omitted = await client.get('/api/v1/reports/view/execution')
    assert omitted.status_code == 200
    assert omitted.json()['total'] >= 5
    demand = await client.get('/api/v1/reports/view/demand', params={'status': 'In Review', 'segment': 'CenterWell'})
    assert demand.status_code == 200
    assert demand.json()['total'] > 0
    assert all(item['status'] == 'In Review' and item['segment'] == 'CenterWell' for item in demand.json()['items'])


@pytest.mark.asyncio
@pytest.mark.parametrize('status,expected', [
    ('A', 200), ('A' * 64, 200), ('', 422), ('A' * 65, 422),
    (' ', 422), (' Passed', 422), ('Passed ', 422), ('In  Review', 422),
    ('Passed1', 422), ('Passed\n', 422), ('{"$ne":""}', 422),
])
async def test_status_format_and_length_boundaries_do_not_mutate_data(api, status, expected):
    """Reject empty, malformed and oversize status filters without writes."""
    client, db = api
    before = await db.test_executions.find({}).sort('_id', 1).to_list(None)
    response = await client.get('/api/v1/reports/view/execution', params={'status': status})
    assert response.status_code == expected
    if expected == 200:
        assert response.json()['total'] == 0 and response.json()['items'] == []
    assert await db.test_executions.find({}).sort('_id', 1).to_list(None) == before


@pytest.mark.asyncio
@pytest.mark.parametrize('path', ['/api/v1/reports/adoption', '/api/v1/reports/view/adoption'])
@pytest.mark.parametrize('params,expected', [
    ({}, 200), ({'limit': 1, 'offset': 0}, 200),
    ({'limit': 100, 'offset': 2147483647}, 200), ({'limit': 0}, 422),
    ({'limit': 101}, 422), ({'offset': -1}, 422), ({'offset': 2147483648}, 422),
    ({'limit': 'invalid'}, 422), ({'offset': 'invalid'}, 422),
])
async def test_pagination_missing_and_boundaries(api, path, params, expected):
    """Validate pagination at both report entry points without mutating data."""
    client, db = api
    before = await db.adoption_snapshots.find({}).sort('_id', 1).to_list(None)
    response = await client.get(path, params=params)
    assert response.status_code == expected
    if expected == 200:
        assert response.json()['limit'] == params.get('limit', 10)
        assert response.json()['offset'] == params.get('offset', 0)
    assert await db.adoption_snapshots.find({}).sort('_id', 1).to_list(None) == before
