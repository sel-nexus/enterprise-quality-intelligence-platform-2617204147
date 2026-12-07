"""Cross-feature journeys against a real, isolated MongoDB database.

Release and platform records have no creation API, so those journeys use
existing seeded relationships.
Reviews are demonstrative and do not represent authenticated authorization.
"""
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
    """Run a real application lifespan against a unique seeded database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_cross_{uuid4().hex}'
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True))
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    try:
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                yield client, cleanup[name]
    finally:
        try:
            await cleanup.drop_database(name)
        finally:
            await cleanup.close()


def intake(application_id):
    return {'initiative': 'Integration coverage', 'requestType': 'Test Automation Request',
            'requestor': 'Dana', 'segment': 'Insurance', 'portfolio': 'Insurance',
            'applicationId': application_id, 'priority': 'High', 'risk': 'Medium',
            'requestedDate': '2026-01-01', 'goLiveDate': '2026-03-01', 'estimatedFte': 2.5}


def asset(application_id='APP-101', suite_id='SUITE-201'):
    return {'name': 'Integration coverage', 'applicationId': application_id, 'suiteId': suite_id,
            'type': 'API', 'automation': 'Automated', 'owner': 'Dana', 'priority': 'High',
            'requirement': 'STORY-310'}


def schedule(application_id='APP-101', suite_id='SUITE-201'):
    return {'name': 'Integration schedule', 'applicationId': application_id, 'suiteId': suite_id,
            'environment': 'QA', 'frequency': 'Daily', 'time': '08:30', 'timezone': 'UTC',
            'owner': 'Dana'}


@pytest.mark.asyncio
async def test_environment_application_release_links_and_failed_associations(api):
    """Resolve linked identities, reject invalid writes, and preserve stored history."""
    client, db = api
    environment_response = await client.get('/api/v1/environments/ENV-001')
    app_response = await client.get('/api/v1/applications/APP-101')
    release_response = await client.get('/api/v1/quality/releases/REL-301')
    assert environment_response.status_code == app_response.status_code == release_response.status_code == 200
    environment, app, release = environment_response.json(), app_response.json(), release_response.json()
    assert environment['linkedApplication'] == {'id': app['id'], 'name': app['name']}
    assert environment['linkedRelease']['id'] == release['id']
    assert environment['linkedRelease']['deploymentStatus'] == release['deploymentStatus']
    page = await client.get('/api/v1/environments', params={'applicationId': app['id'], 'releaseId': release['id']})
    assert page.status_code == 200 and [item['id'] for item in page.json()['items']] == ['ENV-001']
    response = await client.get('/api/v1/environments', params={'applicationId': 'APP-102', 'releaseId': release['id']})
    assert response.status_code == 200
    assert response.json()['total'] == 0
    before = await db.environments.find_one({'_id': 'ENV-001'})
    for payload, status in [({'applicationId': 'APP-MISSING', 'releaseId': 'REL-301'}, 404),
                            ({'applicationId': 'APP-101', 'releaseId': 'REL-MISSING'}, 404),
                            ({'applicationId': 'APP-101', 'releaseId': 'REL-302'}, 422),
                            ({'applicationId': {'$ne': ''}, 'releaseId': 'REL-301'}, 422)]:
        response = await client.put('/api/v1/environments/ENV-001/association', json=payload)
        assert response.status_code == status
        assert await db.environments.find_one({'_id': 'ENV-001'}) == before
    assert (await client.put('/api/v1/environments/MISSING/association', json={'applicationId': 'APP-101'})).status_code == 404
    saved = await client.put('/api/v1/environments/ENV-001/association', json={'applicationId': 'APP-102', 'releaseId': 'REL-302'})
    assert saved.status_code == 200
    assert saved.json()['linkedApplication']['id'] == 'APP-102'
    assert saved.json()['linkedRelease']['id'] == 'REL-302'
    stored = await db.environments.find_one({'_id': 'ENV-001'})
    assert stored['applicationId'] == 'APP-102' and stored['releaseId'] == 'REL-302'
    assert stored['history'] == before['history'] and stored['reservations'] == before['reservations']
    response = await client.get('/api/v1/environments/ENV-001')
    assert response.status_code == 200
    assert response.json() == saved.json()
    unlinked = await client.put('/api/v1/environments/ENV-001/association', json={'applicationId': 'APP-102'})
    assert unlinked.status_code == 200 and unlinked.json()['linkedRelease'] is None
    assert unlinked.json()['currentRelease'] == 'Not linked'


@pytest.mark.asyncio
async def test_environment_stale_and_mismatched_references_are_not_links(api):
    """Keep legacy labels but never present stale references as resolved identities."""
    client, db = api
    await db.environments.update_one({'_id': 'ENV-001'}, {'$set': {'releaseId': 'REL-302'}})
    response = await client.get('/api/v1/environments/ENV-001')
    assert response.status_code == 200
    assert response.json()['linkedApplication']['id'] == 'APP-101'
    assert response.json()['linkedRelease'] is None
    await db.environments.update_one({'_id': 'ENV-001'}, {'$set': {'applicationId': 'APP-MISSING', 'releaseId': 'REL-301'}})
    response = await client.get('/api/v1/environments/ENV-001')
    assert response.status_code == 200
    assert response.json()['linkedApplication'] is None and response.json()['linkedRelease'] is None
    assert response.json()['currentRelease'] == 'Claims 24.4'


@pytest.mark.asyncio
async def test_new_application_suite_asset_schedule_flow(api):
    client, db = api
    app_response = await client.post('/api/v1/applications', json={
        'name': 'Testing Journey Gateway', 'owner': 'Dana', 'segment': 'Insurance', 'capability': 'Benefits'})
    assert app_response.status_code == 201
    app_id = app_response.json()['id']
    suite_response = await client.post('/api/v1/testing/suites', json={
        'name': 'Gateway regression', 'applicationId': app_id, 'owner': 'Dana',
        'frequency': 'Weekly', 'environment': 'QA', 'data': 'Masked data', 'release': 'Not linked'})
    assert suite_response.status_code == 201
    suite = suite_response.json()
    assert suite['applicationId'] == app_id and suite['approval'] == 'Draft'
    created_asset = await client.post('/api/v1/testing/test-assets', json=asset(app_id, suite['id']))
    created_schedule = await client.post('/api/v1/testing/schedules', json=schedule(app_id, suite['id']))
    assert created_asset.status_code == created_schedule.status_code == 201
    report = await client.get('/api/v1/reports/view/test-repository', params={'applicationId': app_id})
    assert report.status_code == 200
    assert report.json()['total'] == 1
    assert report.json()['items'][0]['id'] == created_asset.json()['id']
    assert report.json()['items'][0]['applicationId'] == app_id
    adoption = await client.get('/api/v1/reports/adoption', params={'applicationId': app_id})
    assert adoption.status_code == 200
    assert adoption.json()['total'] == 0 and adoption.json()['items'] == []
    for kind, record, collection in [('test-suites', suite, 'test_suites'),
                                      ('test-assets', created_asset.json(), 'test_assets'),
                                      ('schedules', created_schedule.json(), 'schedules')]:
        params = {'applicationId': app_id}
        if kind != 'test-suites':
            params['suiteId'] = suite['id']
        page = await client.get(f'/api/v1/testing/{kind}', params=params)
        assert page.status_code == 200
        assert page.json()['items'] == [record]
        detail = await client.get(f"/api/v1/testing/{kind}/{record['id']}")
        assert detail.status_code == 200
        assert detail.json() == record
        stored = await db[collection].find_one({'_id': record['id']})
        assert stored['applicationId'] == app_id
        if kind != 'test-suites':
            assert stored['suiteId'] == suite['id']


@pytest.mark.asyncio
async def test_new_suite_links_existing_release_for_same_application(api):
    client, db = api
    application_response = await client.get('/api/v1/applications/APP-101')
    release_response = await client.get('/api/v1/quality/releases/REL-301')
    assert application_response.status_code == release_response.status_code == 200
    application = application_response.json()
    release = release_response.json()
    assert release['applicationId'] == application['id']
    payload = {'name': 'Release regression', 'applicationId': application['id'], 'owner': 'Dana',
               'frequency': 'Weekly', 'environment': 'QA', 'data': 'Masked', 'releaseId': release['id']}
    response = await client.post('/api/v1/testing/suites', json=payload)
    assert response.status_code == 201
    suite = response.json()
    assert suite['releaseId'] == release['id'] and suite['applicationId'] == application['id']
    detail = await client.get(f"/api/v1/testing/test-suites/{suite['id']}")
    assert detail.status_code == 200
    assert detail.json() == suite
    assert (await db.test_suites.find_one({'_id': suite['id']}))['releaseId'] == release['id']
    linked = await client.get(f"/api/v1/quality/releases/{suite['releaseId']}")
    assert linked.status_code == 200
    assert linked.json()['id'] == release['id']
    suites = await client.get(f"/api/v1/quality/releases/{release['id']}/suites")
    assert suites.status_code == 200
    assert {item['id'] for item in suites.json()['items']} == {release['suiteId'], suite['id']}
    assert all(item['applicationId'] == application['id'] for item in suites.json()['items'])
    page = await client.get('/api/v1/quality/releases', params={'applicationId': application['id'], 'limit': 1})
    assert page.status_code == 200
    assert page.json()['total'] == 1
    assert page.json()['items'][0]['id'] == release['id']


@pytest.mark.asyncio
async def test_release_selection_is_application_filtered_and_paginated(api):
    client, db = api
    await db.releases.insert_many([
        {'_id': f'RELEASE-PAGE-{i:03}', 'name': f'Release {i}', 'applicationId': 'APP-101'}
        for i in range(105)
    ])
    first_response = await client.get('/api/v1/quality/releases', params={'applicationId': 'APP-101', 'limit': 100, 'offset': 0})
    second_response = await client.get('/api/v1/quality/releases', params={'applicationId': 'APP-101', 'limit': 100, 'offset': 100})
    assert first_response.status_code == second_response.status_code == 200
    first, second = first_response.json(), second_response.json()
    assert first['total'] == second['total'] == 106
    assert len(first['items']) == 100 and len(second['items']) == 6
    assert all(item['applicationId'] == 'APP-101' for item in first['items'] + second['items'])
    assert len({item['id'] for item in first['items'] + second['items']}) == 106
    missing = await client.get('/api/v1/quality/releases', params={'applicationId': 'APP-MISSING'})
    assert missing.status_code == 200
    assert missing.json()['total'] == 0


@pytest.mark.asyncio
async def test_suite_rejects_bad_release_links_without_orphan_writes(api):
    client, db = api
    created = await client.post('/api/v1/applications', json={
        'name': 'No release application', 'owner': 'Dana', 'segment': 'Insurance', 'capability': 'Benefits'})
    assert created.status_code == 201
    app_id = created.json()['id']
    payload = {'name': 'Invalid link', 'applicationId': 'APP-101', 'owner': 'Dana',
               'frequency': 'Weekly', 'environment': 'QA', 'data': 'Masked'}
    before = await db.test_suites.count_documents({})
    release_before = await db.releases.find_one({'_id': 'REL-301'})
    for changes, status in [({'applicationId': 'APP-MISSING', 'releaseId': 'REL-301'}, 404),
                            ({'releaseId': 'REL-MISSING'}, 404),
                            ({'releaseId': 'REL-302'}, 422),
                            ({'applicationId': app_id, 'releaseId': 'REL-301'}, 422),
                            ({'release': 'Invented release'}, 422),
                            ({'releaseId': {'$ne': ''}}, 422)]:
        assert (await client.post('/api/v1/testing/suites', json={**payload, **changes})).status_code == status
    assert await db.test_suites.count_documents({}) == before
    assert await db.test_suites.count_documents({'name': 'Invalid link'}) == 0
    assert await db.releases.find_one({'_id': 'REL-301'}) == release_before
    suites = await client.get('/api/v1/quality/releases/REL-301/suites')
    assert suites.status_code == 200
    assert suites.json()['total'] == 1
    unlinked = await client.post('/api/v1/testing/suites', json={**payload, 'applicationId': app_id})
    assert unlinked.status_code == 201
    assert unlinked.json()['releaseId'] is None
    assert (await db.test_suites.find_one({'_id': unlinked.json()['id']}))['releaseId'] is None


@pytest.mark.asyncio
async def test_release_suite_lookup_is_bounded_scoped_and_deduplicated(api):
    client, db = api
    await db.test_suites.update_one({'_id': 'SUITE-201'}, {'$set': {'releaseId': 'REL-301'}})
    await db.test_suites.insert_many([
        {'_id': f'SUITE-PAGE-{i:03}', 'name': f'Suite {i}', 'applicationId': 'APP-101', 'releaseId': 'REL-301'}
        for i in range(105)
    ] + [{'_id': 'SUITE-BAD', 'name': 'Wrong app', 'applicationId': 'APP-102', 'releaseId': 'REL-301'}])
    first = await client.get('/api/v1/quality/releases/REL-301/suites', params={'limit': 100})
    second = await client.get('/api/v1/quality/releases/REL-301/suites', params={'limit': 100, 'offset': 100})
    assert first.status_code == second.status_code == 200
    assert first.json()['total'] == second.json()['total'] == 106
    items = first.json()['items'] + second.json()['items']
    assert len(first.json()['items']) == 100 and len(second.json()['items']) == 6
    assert len({item['id'] for item in items}) == 106
    assert all(item['applicationId'] == 'APP-101' for item in items)
    assert (await client.get('/api/v1/quality/releases/MISSING/suites')).status_code == 404
    assert (await client.get('/api/v1/quality/releases/REL-301/suites', params={'limit': 101})).status_code == 422
    await db.test_suites.update_one({'_id': 'SUITE-202'}, {'$set': {'releaseId': 'REL-301'}})
    conflicting = await client.get('/api/v1/quality/releases/REL-302/suites')
    assert conflicting.status_code == 200
    assert conflicting.json()['total'] == 0
    await db.releases.update_one({'_id': 'REL-302'}, {'$unset': {'suiteId': ''}})
    empty = await client.get('/api/v1/quality/releases/REL-302/suites')
    assert empty.status_code == 200
    assert empty.json()['items'] == [] and empty.json()['total'] == 0


@pytest.mark.asyncio
async def test_new_application_flows_into_demand_and_audit(api):
    client, db = api
    created = await client.post('/api/v1/applications', json={
        'name': 'Integration Benefits Gateway', 'owner': 'Dana', 'segment': 'Insurance',
        'capability': 'Benefits'})
    assert created.status_code == 201
    application = created.json()
    response = await client.post('/api/v1/demand', json=intake(application['id']))
    assert response.status_code == 201
    demand = response.json()
    assert demand['applicationId'] == application['id'] and demand['application'] == application['name']
    triage = {'status': 'Queued', 'actor': 'Dana', 'reason': 'Ready for review'}
    approval = {'decision': 'Approved', 'actor': 'Lee', 'reason': 'Capacity confirmed', 'committedFte': 2}
    assert (await client.post(f"/api/v1/demand/{demand['id']}/triage", json=triage)).status_code == 200
    approved = await client.post(f"/api/v1/demand/{demand['id']}/approval", json=approval)
    assert approved.status_code == 200
    reread = await client.get(f"/api/v1/demand/{demand['id']}")
    app_read = await client.get(f"/api/v1/applications/{application['id']}")
    assert reread.status_code == app_read.status_code == 200
    stored_app = await db.applications.find_one({'_id': application['id']})
    stored = await db.demand.find_one({'_id': demand['id']})
    assert stored_app['name'] == app_read.json()['name'] == stored['application']
    assert stored['applicationId'] == stored_app['_id']
    assert stored['status'] == stored['approvalStatus'] == 'Approved' and stored['committedFte'] == 2
    assert reread.json()['history'] == approved.json()['history'] == stored['history']
    assert [event['type'] for event in stored['history']] == ['Intake', 'Triage', 'Approval']
    assert stored['history'][0]['actor'] == 'Dana'
    assert all(stored['history'][i]['actor'] == event['actor'] and
               stored['history'][i]['reason'] == event['reason'] and stored['history'][i]['at']
               for i, event in [(1, triage), (2, approval)])


@pytest.mark.asyncio
async def test_seeded_testing_release_and_platform_relationships_and_audit(api):
    client, db = api
    app_response = await client.get('/api/v1/applications/APP-101')
    suite_response = await client.get('/api/v1/testing/test-suites/SUITE-201')
    release_response = await client.get('/api/v1/quality/releases/REL-301')
    assert app_response.status_code == suite_response.status_code == release_response.status_code == 200
    app, suite, release = app_response.json(), suite_response.json(), release_response.json()
    execution_response = await client.get(f"/api/v1/testing/executions/{release['executionId']}")
    procedure_response = await client.get('/api/v1/quality/procedures/PROC-01')
    assert execution_response.status_code == procedure_response.status_code == 200
    execution, procedure = execution_response.json(), procedure_response.json()
    assert app['id'] == suite['applicationId'] == release['applicationId'] == execution['applicationId']
    assert suite['id'] == release['suiteId'] == execution['suiteId']
    assert procedure['releaseId'] == release['id'] and procedure['applicationId'] == app['id']
    for case_id in release['testCases']:
        case_response = await client.get(f'/api/v1/testing/test-assets/{case_id}')
        assert case_response.status_code == 200
        assert case_response.json()['applicationId'] == app['id'] and case_response.json()['suiteId'] == suite['id']
    new_asset = await client.post('/api/v1/testing/test-assets', json=asset())
    new_schedule = await client.post('/api/v1/testing/schedules', json=schedule())
    assert new_asset.status_code == new_schedule.status_code == 201
    for kind, saved in [('test-assets', new_asset.json()), ('schedules', new_schedule.json())]:
        page = await client.get(f'/api/v1/testing/{kind}', params={'applicationId': app['id'], 'suiteId': suite['id'], 'limit': 100})
        assert page.status_code == 200
        assert saved['id'] in [row['id'] for row in page.json()['items']]
        detail = await client.get(f"/api/v1/testing/{kind}/{saved['id']}")
        assert detail.status_code == 200
        assert detail.json() == saved
    for collection, saved in [('test_assets', new_asset.json()), ('schedules', new_schedule.json())]:
        stored = await db[collection].find_one({'_id': saved['id']})
        assert stored['applicationId'] == app['id'] and stored['suiteId'] == suite['id']

    node_response = await client.get('/api/v1/platform/nodes/NODE-07')
    edge_response = await client.get('/api/v1/platform/edges/EDGE-06')
    data_response = await client.get('/api/v1/platform/test-data/DATA-01')
    review_response = await client.get('/api/v1/platform/reviews/REV-01')
    assert node_response.status_code == edge_response.status_code == data_response.status_code == review_response.status_code == 200
    node, edge, data, review = node_response.json(), edge_response.json(), data_response.json(), review_response.json()
    agent_response = await client.get(f"/api/v1/platform/agents/{review['agentId']}")
    assert agent_response.status_code == 200
    agent = agent_response.json()
    assert node['applicationId'] == app['id']
    assert node['suiteId'] == suite['id'] and edge['targetId'] == node['id']
    source = await client.get(f"/api/v1/platform/nodes/{edge['sourceId']}")
    assert source.status_code == 200
    assert source.json()['applicationId'] == app['id']
    assert data['applicationId'] == review['applicationId'] == app['id'] and data['suiteId'] == suite['id']
    assert agent['id'] == review['agentId']
    decision = {'decision': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed sample evidence'}
    decided = await client.post('/api/v1/platform/reviews/REV-01/decision', json=decision)
    assert decided.status_code == 200
    assert decided.json()['status'] == 'Approved'
    quality_decision = {'reviewer': 'Lee', 'reason': 'Evidence reviewed', 'decision': 'Approved'}
    reviewed = await client.post('/api/v1/quality/releases/REL-301/review', json=quality_decision)
    assert reviewed.status_code == 200
    assert reviewed.json()['reviewStatus'] == 'Approved'
    stored_review = await db.platform_reviews.find_one({'_id': review['id']})
    stored_release = await db.releases.find_one({'_id': release['id']})
    review_read = await client.get('/api/v1/platform/reviews/REV-01')
    release_read = await client.get('/api/v1/quality/releases/REL-301')
    assert review_read.status_code == release_read.status_code == 200
    assert review_read.json()['history'] == stored_review['history'] == decided.json()['history']
    assert release_read.json()['history'] == stored_release['history'] == reviewed.json()['history']
    assert all(stored_review['history'][0][key] == value for key, value in decision.items())
    assert all(stored_release['history'][0][key] == value for key, value in quality_decision.items())
    assert stored_release['history'][0]['type'] == 'Review'
    assert stored_review['history'][0]['at'] and stored_release['history'][0]['at']
    assert stored_release['applicationId'] == stored_review['applicationId'] == app['id']
    assert (await db.test_suites.find_one({'_id': suite['id']}))['applicationId'] == app['id']
    assert (await db.test_executions.find_one({'_id': execution['id']}))['suiteId'] == suite['id']


@pytest.mark.asyncio
async def test_missing_and_mismatched_links_rejected_without_orphans(api):
    client, db = api
    app_response = await client.post('/api/v1/applications', json={
        'name': 'New unmatched application', 'owner': 'Dana', 'segment': 'Insurance', 'capability': 'Benefits'})
    assert app_response.status_code == 201
    new_app = app_response.json()['id']
    before = {collection: await db[collection].count_documents({})
              for collection in ('applications', 'demand', 'test_assets', 'test_suites', 'schedules')}
    invalid_demand = await client.post('/api/v1/demand', json=intake('APP-MISSING'))
    assert invalid_demand.status_code == 404
    assert invalid_demand.json()['detail'] == 'Application not found'
    for app_id, suite_id in [('APP-MISSING', 'SUITE-201'), ('APP-101', 'SUITE-MISSING'),
                             ('APP-101', 'SUITE-202'), (new_app, 'SUITE-201')]:
        for path, body in [('/api/v1/testing/test-assets', asset(app_id, suite_id)),
                           ('/api/v1/testing/schedules', schedule(app_id, suite_id))]:
            response = await client.post(path, json=body)
            assert response.status_code == 422
            assert response.json()['detail'] == 'Select a suite belonging to the application.'
    assert {collection: await db[collection].count_documents({}) for collection in before} == before
    assert await db.demand.count_documents({'applicationId': 'APP-MISSING'}) == 0
    for collection in ('test_assets', 'schedules'):
        assert await db[collection].count_documents({'applicationId': {'$in': ['APP-MISSING', new_app]}}) == 0
        assert await db[collection].count_documents({'suiteId': 'SUITE-MISSING'}) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize('missing_field,expected', [('applicationId', 'Related application not found'),
                                                   ('agentId', 'Related agent not found')])
async def test_platform_decision_with_missing_upstream_does_not_change_review(api, missing_field, expected):
    client, db = api
    await db.platform_reviews.update_one({'_id': 'REV-01'}, {'$set': {missing_field: 'missing'}})
    before = await db.platform_reviews.find_one({'_id': 'REV-01'})
    response = await client.post('/api/v1/platform/reviews/REV-01/decision', json={
        'decision': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed sample evidence'})
    assert response.status_code == 404
    assert response.json()['detail'] == expected
    assert await db.platform_reviews.find_one({'_id': 'REV-01'}) == before
    reread = await client.get('/api/v1/platform/reviews/REV-01')
    assert reread.status_code == 200
    assert reread.json()['status'] == 'Pending' and reread.json()['history'] == []


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,collection', [('releases', 'releases'), ('procedures', 'governance_procedures')])
@pytest.mark.parametrize('params,status,expected_total', [
    ({}, 200, 5),
    ({'applicationId': ''}, 422, None),
    ({'applicationId': 'x' * 80}, 200, 0),
    ({'applicationId': 'x' * 81}, 422, None),
    ({'applicationId': '{"$ne":""}'}, 200, 0),
    ({'applicationId': 'APP-101'}, 200, 1),
    ({'applicationId': 'APP-MISSING'}, 200, 0),
])
async def test_quality_application_filter_boundaries_preserve_data(api, kind, collection, params, status, expected_total):
    """Check exact filter behavior and verify reads never change stored records."""
    client, db = api
    before = await db[collection].find({}).sort('_id', 1).to_list(None)
    response = await client.get(f'/api/v1/quality/{kind}', params=params)
    assert response.status_code == status
    if status == 200:
        body = response.json()
        assert body['total'] == expected_total
        assert len(body['items']) == expected_total
        if params.get('applicationId') == 'APP-101':
            assert all(item['applicationId'] == 'APP-101' for item in body['items'])
    assert await db[collection].find({}).sort('_id', 1).to_list(None) == before


@pytest.mark.asyncio
@pytest.mark.parametrize('path,collection,total', [
    ('/api/v1/quality/releases', 'releases', 5),
    ('/api/v1/quality/procedures', 'governance_procedures', 5),
    ('/api/v1/quality/releases/REL-301/suites', 'test_suites', 1),
])
@pytest.mark.parametrize('offset,status', [(2147483647, 200), (2147483648, 422)])
async def test_quality_offset_int32_boundaries_preserve_data(api, path, collection, total, offset, status):
    """Allow the maximum Mongo skip and reject the next value without writes."""
    client, db = api
    before = await db[collection].find({}).sort('_id', 1).to_list(None)
    response = await client.get(path, params={'offset': offset})
    assert response.status_code == status
    if status == 200:
        assert response.json() == {'items': [], 'total': total, 'limit': 50, 'offset': offset}
    assert await db[collection].find({}).sort('_id', 1).to_list(None) == before
