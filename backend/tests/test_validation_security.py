"""Exercise validation and stored-text security through HTTP and real MongoDB."""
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
    """Use a uniquely named seeded database, then remove only that database."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_security_{uuid4().hex}'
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


APPLICATION = {'name': 'Security sample', 'owner': 'Dana', 'segment': 'Insurance', 'capability': 'Benefits'}
SUITE = {'name': 'Security suite', 'applicationId': 'APP-101', 'owner': 'Dana', 'frequency': 'Weekly', 'environment': 'QA', 'data': 'Masked', 'releaseId': 'REL-301', 'release': 'Not linked'}
ASSET = {'name': 'Security asset', 'applicationId': 'APP-101', 'suiteId': 'SUITE-201', 'type': 'API', 'automation': 'Manual', 'owner': 'Dana', 'priority': 'High', 'requirement': 'STORY-1'}
SCHEDULE = {'name': 'Security schedule', 'applicationId': 'APP-101', 'suiteId': 'SUITE-201', 'environment': 'QA', 'frequency': 'Daily', 'time': '08:30', 'timezone': 'UTC', 'owner': 'Dana'}
DEMAND = {'initiative': 'Security request', 'requestType': 'Test Automation Request', 'requestor': 'Dana', 'segment': 'Insurance', 'portfolio': 'Insurance', 'applicationId': 'APP-101', 'priority': 'High', 'risk': 'Medium', 'requestedDate': '2026-01-01', 'goLiveDate': '2026-03-01', 'estimatedFte': 2.5}
TRIAGE = {'status': 'Queued', 'actor': 'Dana', 'reason': 'Reviewed'}
APPROVAL = {'decision': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed', 'committedFte': 1}
REVIEW = {'reviewer': 'Dana', 'reason': 'Reviewed', 'decision': 'Approved'}
WAIVER = {'reviewer': 'Dana', 'reason': 'Reviewed'}
PLATFORM = {'decision': 'Approved', 'actor': 'Dana', 'reason': 'Reviewed'}


@pytest.mark.asyncio
async def test_suite_input_rejects_each_invalid_field_without_mongo_changes(api):
    client, db = api
    before = await db.test_suites.find().sort('_id', 1).to_list(None)
    required = ('name', 'applicationId', 'owner', 'frequency', 'environment', 'data')
    lengths = {'name': 120, 'applicationId': 80, 'owner': 100,
               'environment': 80, 'data': 120, 'releaseId': 80}
    cases = [({key: value for key, value in SUITE.items() if key != field}, f'missing {field}')
             for field in required]
    for field in SUITE:
        for value, label in [(False, 'boolean'), (42, 'number'), ([], 'array'),
                             ({'$ne': None}, 'operator'), ('', 'empty'), ('   ', 'whitespace')]:
            cases.append(({**SUITE, field: value}, f'{field} {label}'))
        if field in required:
            cases.append(({**SUITE, field: None}, f'{field} null'))
    for field, limit in lengths.items():
        cases.append(({**SUITE, field: 'x' * (limit + 1)}, f'{field} overlength'))
    cases += [({**SUITE, 'frequency': 'Yearly'}, 'invalid frequency'),
              ({**SUITE, 'release': 'Invented'}, 'invalid release sentinel'),
              ({**SUITE, '$set': {'owner': 'attacker'}}, 'top-level operator'),
              ({**SUITE, 'unknown': 'value'}, 'unknown field')]
    for payload, label in cases:
        response = await client.post('/api/v1/testing/suites', json=payload)
        assert response.status_code == 422, (label, response.text)
        assert await db.test_suites.find().sort('_id', 1).to_list(None) == before, label


@pytest.mark.asyncio
async def test_suite_input_accepts_length_limits_and_optional_release(api):
    client, db = api
    app_id, release_id = 'a' * 80, 'r' * 80
    await db.applications.insert_one({'_id': app_id, 'name': 'Boundary app'})
    await db.releases.insert_one({'_id': release_id, 'name': 'Boundary release', 'applicationId': app_id})
    for field, value in [('name', 'x' * 120), ('applicationId', app_id),
                         ('owner', 'x' * 100), ('environment', 'x' * 80),
                         ('data', 'x' * 120), ('releaseId', release_id)]:
        payload = {**SUITE, field: value}
        if field == 'applicationId':
            payload['releaseId'] = None
        if field == 'releaseId':
            payload['applicationId'] = app_id
        response = await client.post('/api/v1/testing/suites', json=payload)
        assert response.status_code == 201, (field, response.text)
        assert response.json()[field] == value
        assert (await db.test_suites.find_one({'_id': response.json()['id']}))[field] == value
    for optional in ({}, {'releaseId': None, 'release': None}):
        payload = {key: value for key, value in SUITE.items() if key not in ('releaseId', 'release')}
        response = await client.post('/api/v1/testing/suites', json={**payload, **optional})
        assert response.status_code == 201
        assert response.json()['releaseId'] is None
        assert (await db.test_suites.find_one({'_id': response.json()['id']}))['releaseId'] is None


@pytest.mark.asyncio
async def test_required_fields_invalid_scalars_and_oversize_leave_all_writes_unchanged(api):
    client, db = api
    cases = [
        ('POST', '/api/v1/applications', 'applications', APPLICATION, ['name', 'owner', 'segment', 'capability'], {'name': 42, 'score': '42', 'description': 'x' * 201}),
        ('POST', '/api/v1/testing/test-assets', 'test_assets', ASSET, list(ASSET), {'owner': False, 'name': 'x' * 121}),
        ('PUT', '/api/v1/testing/test-assets/TC-1000', 'test_assets', ASSET, list(ASSET), {'owner': False, 'name': 'x' * 121}),
        ('POST', '/api/v1/testing/schedules', 'schedules', SCHEDULE, ['name', 'applicationId', 'suiteId', 'environment', 'frequency', 'time', 'timezone'], {'name': 8, 'name_oversize': 'x' * 121}),
        ('PUT', '/api/v1/testing/schedules/SCH-1', 'schedules', SCHEDULE, ['name', 'applicationId', 'suiteId', 'environment', 'frequency', 'time', 'timezone'], {'name': 8, 'name_oversize': 'x' * 121}),
        ('POST', '/api/v1/demand', 'demand', DEMAND, list(DEMAND), {'requestor': 9, 'estimatedFte': 'not-a-number', 'notes': 'x' * 1001, 'goLiveDate': 'not-a-date'}),
        ('POST', '/api/v1/demand/DEM-101/triage', 'demand', TRIAGE, list(TRIAGE), {'actor': 17, 'reason': 'x' * 501}),
        ('POST', '/api/v1/demand/DEM-101/approval', 'demand', APPROVAL, list(APPROVAL), {'committedFte': 'bad', 'reason': 'x' * 501}),
        ('POST', '/api/v1/quality/releases/REL-301/review', 'releases', REVIEW, list(REVIEW), {'reviewer': True, 'reason': 'x' * 501}),
        ('POST', '/api/v1/quality/releases/REL-301/gates/GATE-14/waiver', 'releases', WAIVER, list(WAIVER), {'reviewer': 5, 'reason': 'x' * 501}),
        ('POST', '/api/v1/platform/reviews/REV-01/decision', 'platform_reviews', PLATFORM, list(PLATFORM), {'actor': 5, 'reason': 'x' * 501}),
    ]
    for method, url, collection, valid, required, invalid in cases:
        before = await db[collection].find().sort('_id', 1).to_list(None)
        payloads = [{key: value for key, value in valid.items() if key != missing} for missing in required]
        payloads += [{**valid, ('name' if key == 'name_oversize' else key): value} for key, value in invalid.items()]
        for payload in payloads:
            response = await client.request(method, url, json=payload)
            assert response.status_code == 422, (method, url, payload, response.text)
            assert await db[collection].find().sort('_id', 1).to_list(None) == before

    before = await db.applications.find_one({'_id': 'APP-101'})
    for payload in ({}, {'owner': None}, {'owner': 12}, {'score': True}, {'name': 'x' * 201}, {'score': 101}):
        response = await client.patch('/api/v1/applications/APP-101', json=payload)
        assert response.status_code == 422, (payload, response.text)
        assert await db.applications.find_one({'_id': 'APP-101'}) == before


@pytest.mark.asyncio
async def test_operator_objects_and_extra_operators_cannot_change_records(api):
    client, db = api
    cases = [
        ('POST', '/api/v1/applications', 'applications', {**APPLICATION, 'owner': {'$ne': None}}),
        ('PATCH', '/api/v1/applications/APP-101', 'applications', {'$set': {'owner': 'attacker'}}),
        ('PATCH', '/api/v1/applications/APP-101', 'applications', {'owner': {'$gt': ''}}),
        ('POST', '/api/v1/testing/test-assets', 'test_assets', {**ASSET, 'applicationId': {'$ne': None}}),
        ('PUT', '/api/v1/testing/test-assets/TC-1000', 'test_assets', {**ASSET, '$set': {'approval': 'Approved'}}),
        ('POST', '/api/v1/testing/schedules', 'schedules', {**SCHEDULE, 'suiteId': {'$ne': None}}),
        ('PUT', '/api/v1/testing/schedules/SCH-1', 'schedules', {**SCHEDULE, 'owner': {'$regex': '.*'}}),
        ('POST', '/api/v1/demand', 'demand', {**DEMAND, 'applicationId': {'$ne': None}}),
        ('POST', '/api/v1/demand/DEM-101/triage', 'demand', {**TRIAGE, '$set': {'status': 'Delivered'}}),
        ('POST', '/api/v1/demand/DEM-101/approval', 'demand', {**APPROVAL, 'decision': {'$ne': 'Rejected'}}),
        ('POST', '/api/v1/quality/releases/REL-301/review', 'releases', {**REVIEW, 'reviewer': {'$ne': None}}),
        ('POST', '/api/v1/quality/releases/REL-301/gates/GATE-14/waiver', 'releases', {**WAIVER, '$set': {'gates': []}}),
        ('POST', '/api/v1/platform/reviews/REV-01/decision', 'platform_reviews', {**PLATFORM, 'decision': {'$ne': 'Rejected'}}),
    ]
    for method, url, collection, payload in cases:
        before = await db[collection].find().sort('_id', 1).to_list(None)
        response = await client.request(method, url, json=payload)
        assert response.status_code == 422, (url, response.text)
        assert await db[collection].find().sort('_id', 1).to_list(None) == before

    # A query string is a literal string, not a Mongo filter object.
    result = await client.get('/api/v1/testing/test-assets', params={'applicationId': '{"$ne":null}'})
    assert result.status_code == 200
    assert result.json()['total'] == 0 and result.json()['items'] == []
    result = await client.get('/api/v1/testing/test-assets', params={'limit': '{"$gt":0}'})
    assert result.status_code == 422


@pytest.mark.asyncio
async def test_profile_and_environment_models_reject_invalid_writes_without_mutation(api):
    """Check every required field and applicable boundaries against real MongoDB."""
    client, db = api
    preferences = {
        'savedFilters': ['High risk'], 'favoriteApplications': ['APP-101'],
        'favoriteSegments': ['Insurance'], 'notifications': 'in-app',
        'dashboard': 'standard', 'assistant': 'show', 'landingPage': 'persona',
    }
    reservation = {
        'actor': 'Dana', 'purpose': 'Regression',
        'start': '2030-01-01T10:00:00Z', 'end': '2030-01-01T11:00:00Z',
    }
    readiness = {
        'actor': 'Dana', 'availability': 'Available', 'health': 'Healthy',
        'dataRefreshStatus': 'Ready', 'readiness': 'Ready', 'note': 'Manual check',
    }
    cases = [
        ('PUT', '/api/v1/profiles/Executive Leadership/preferences', 'profiles', preferences,
         {'savedFilters': ['x' * 101], 'favoriteApplications': ['x' * 101],
          'favoriteSegments': ['x' * 101], 'notifications': 'x' * 101,
          'dashboard': 'x' * 101, 'assistant': 'x' * 101, 'landingPage': 'x' * 101}),
        ('POST', '/api/v1/environments/ENV-001/reservations', 'environments', reservation,
         {'actor': 'x' * 101, 'purpose': 'x' * 201, 'start': 'x' * 201, 'end': 'x' * 201}),
        ('POST', '/api/v1/environments/ENV-003/readiness', 'environments', readiness,
         {'actor': 'x' * 101, 'availability': 'x' * 101, 'health': 'x' * 101,
          'dataRefreshStatus': 'x' * 101, 'readiness': 'x' * 101, 'note': 'x' * 301}),
    ]
    for method, url, collection, valid, overlength in cases:
        before = await db[collection].find().sort('_id', 1).to_list(None)
        payloads = [({}, 'empty body')]
        for field, value in valid.items():
            payloads.extend([
                ({key: item for key, item in valid.items() if key != field}, f'missing {field}'),
                ({**valid, field: False}, f'invalid type {field}'),
                ({**valid, field: [''] if isinstance(value, list) else ''}, f'empty {field}'),
                ({**valid, field: overlength[field]}, f'overlength {field}'),
                ({**valid, field: {'$ne': None}}, f'operator object {field}'),
            ])
            if isinstance(value, list):
                payloads.append(({**valid, field: [{'$ne': None}]}, f'operator list item {field}'))
        payloads.append(({**valid, '$set': {'actor': 'attacker'}}, 'top-level operator'))
        if collection == 'profiles':
            for field, limit in [('savedFilters', 20), ('favoriteApplications', 20), ('favoriteSegments', 5)]:
                payloads.append(({**valid, field: ['x'] * (limit + 1)}, f'overlength list {field}'))
        for payload, label in payloads:
            response = await client.request(method, url, json=payload)
            assert response.status_code == 422, (method, url, label, response.text)
            assert await db[collection].find().sort('_id', 1).to_list(None) == before, (url, label)


@pytest.mark.asyncio
async def test_script_like_application_text_is_stored_and_returned_verbatim(api):
    client, db = api
    text = '<img src=x onerror="window.__eqipXss=1">'
    created = await client.post('/api/v1/applications', json={**APPLICATION, 'name': text, 'description': '<script>window.__eqipXss=1</script>'})
    assert created.status_code == 201
    record = created.json()
    assert record['name'] == text
    assert record['description'] == '<script>window.__eqipXss=1</script>'
    stored = await db.applications.find_one({'_id': record['id']})
    assert stored['name'] == text and stored['description'] == record['description']
    reread = await client.get(f"/api/v1/applications/{record['id']}")
    assert reread.status_code == 200
    assert reread.json()['name'] == text and reread.json()['description'] == record['description']
