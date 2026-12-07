"""Verify inventory import and version history with real MongoDB."""
import csv
import io
import json
import httpx
import pytest
from app.main import create_app
from test_testing import api, asset


@pytest.mark.asyncio
async def test_import_json_csv_validation_conflicts_and_persistence(api):
    client, db, settings = api
    base = '/api/v1/testing/test-assets'
    original = await db.test_assets.find_one({'_id': 'TC-1000'})
    rows = [asset(), {**asset(), 'name': ' NEW COVERAGE '},
            {**asset(), 'name': 'Broken', 'suiteId': 'SUITE-202'},
            {**asset(), 'name': 'Injection', 'applicationId': {'$ne': ''}},
            {**asset(), 'name': 'Claims core journey'}, {'name': 'Missing'}]
    response = await client.post(f'{base}/import', json={'format': 'json', 'content': json.dumps(rows)})
    assert response.status_code == 200
    result = response.json()
    assert result['created'] == 1
    assert [row['status'] for row in result['results']] == ['created', 'conflict', 'invalid', 'invalid', 'conflict', 'invalid']
    record_id = result['results'][0]['id']
    assert await db.test_assets.find_one({'_id': 'TC-1000'}) == original
    assert (await db.test_assets.find_one({'_id': record_id}))['_asset_history'][0]['action'] == 'import'
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=list(asset()))
    writer.writeheader()
    writer.writerow({**asset(), 'name': 'CSV, quoted'})
    writer.writerow({**asset(), 'name': 'Invalid CSV', 'priority': 'Urgent'})
    csv_result = await client.post(f'{base}/import', json={'format': 'csv', 'content': stream.getvalue()})
    assert csv_result.status_code == 200
    assert [row['status'] for row in csv_result.json()['results']] == ['created', 'invalid']
    count = await db.test_assets.count_documents({})
    for fmt, content in [('json', '{'), ('json', '{}'), ('json', '[]'), ('json', json.dumps([asset()] * 201)),
                         ('csv', 'name,name\na,b'), ('csv', 'name\n"unfinished')]:
        assert (await client.post(f'{base}/import', json={'format': fmt, 'content': content})).status_code == 422
    assert (await client.post(f'{base}/import', json={'format': 'xml', 'content': 'x'})).status_code == 422
    assert await db.test_assets.count_documents({}) == count
    restarted = create_app(settings)
    async with restarted.router.lifespan_context(restarted):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=restarted), base_url='http://test') as other:
            assert (await other.get(f'{base}/{record_id}')).json()['name'] == 'New coverage'
            assert (await other.get(f'{base}/{record_id}/history')).json()['items'][0]['action'] == 'import'


@pytest.mark.asyncio
async def test_asset_history_lifecycle_legacy_and_bounded_retention(api):
    client, db, _ = api
    base = '/api/v1/testing/test-assets'
    assert (await client.get(f'{base}/missing/history')).status_code == 404
    baseline = (await client.get(f'{base}/TC-1000/history')).json()['items'][0]
    assert baseline['version'] == 0 and baseline['at'] is None and baseline['snapshot']['approval'] == 'Approved'
    assert (await client.post(f'{base}/TC-1000/retire')).status_code == 200
    legacy = (await client.get(f'{base}/TC-1000/history')).json()['items']
    assert [entry['action'] for entry in legacy] == ['retire', 'baseline']
    saved = (await client.post(base, json=asset())).json()
    record_id = saved['id']
    assert (await client.post(f'{base}/{record_id}/approve')).status_code == 200
    assert (await client.put(f'{base}/{record_id}', json={**asset(), 'owner': 'Robin'})).status_code == 200
    clone = (await client.post(f'{base}/{record_id}/clone')).json()
    assert (await client.get(f"{base}/{clone['id']}/history")).json()['items'][0]['action'] == 'clone'
    assert (await client.post(f'{base}/{record_id}/retire')).status_code == 200
    history = (await client.get(f'{base}/{record_id}/history')).json()['items']
    assert [entry['action'] for entry in history] == ['retire', 'edit', 'approve', 'create']
    assert history[1]['snapshot']['owner'] == 'Robin' and history[2]['snapshot']['approval'] == 'Approved'
    before = await db.test_assets.find_one({'_id': record_id})
    assert (await client.put(f'{base}/{record_id}', json=asset())).status_code == 409
    assert await db.test_assets.find_one({'_id': record_id}) == before
    for _ in range(52):
        assert (await client.post(f"{base}/{clone['id']}/approve")).status_code == 200
    retained = (await client.get(f"{base}/{clone['id']}/history")).json()
    assert retained['retention'] == len(retained['items']) == 50
    assert retained['items'][0]['version'] == 53 and retained['items'][-1]['version'] == 4
