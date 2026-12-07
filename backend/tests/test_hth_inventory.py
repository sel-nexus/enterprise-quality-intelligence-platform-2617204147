"""Exercise fictional testing inventories through real Mongo-backed HTTP routes."""
from uuid import uuid4
import os
import httpx
import pytest
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed import seed_database
from app.main import create_app


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,collection,record_id', [
    ('defects', 'defects', 'DEF-401'), ('unit-results', 'unit_results', 'UNIT-601')])
async def test_inventory_pages_details_and_links(kind, collection, record_id):
    """Check bounded, linked reads and idempotent seeding against MongoDB."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_inventory_{uuid4().hex}'
    cleanup = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    app = create_app(Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True))
    try:
        async with app.router.lifespan_context(app):
            db = app.state.database
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
                base = f'/api/v1/testing/{kind}'
                response = await client.get(base, params={'applicationId': 'APP-101', 'limit': 1})
                assert response.status_code == 200
                page = response.json()
                assert page['total'] == 1 and page['items'][0]['id'] == record_id
                detail = await client.get(f'{base}/{record_id}')
                assert detail.status_code == 200 and detail.json() == page['items'][0]
                record = detail.json()
                assert (await db[collection].find_one({'_id': record_id}))['applicationId'] == 'APP-101'
                assert await db.applications.find_one({'_id': record['applicationId']})
                assert (await db.releases.find_one({'_id': record['releaseId']}))['applicationId'] == record['applicationId']
                if record.get('executionId'):
                    assert (await db.test_executions.find_one({'_id': record['executionId']}))['applicationId'] == record['applicationId']
                missing_page = await client.get(base, params={'applicationId': 'missing'})
                assert missing_page.status_code == 200
                assert missing_page.json()['items'] == []
                assert (await client.get(base, params={'limit': 101})).status_code == 422
                assert (await client.get(base, params={'offset': -1})).status_code == 422
                assert (await client.get(f'{base}/missing')).status_code == 404
                assert (await client.get(base, params={'applicationId': 'x' * 81})).status_code == 422
                await db[collection].update_one({'_id': record_id}, {'$set': {'status': 'Preserved'}})
                await seed_database(db)
                assert (await db[collection].find_one({'_id': record_id}))['status'] == 'Preserved'
    finally:
        await cleanup.drop_database(name)
        await cleanup.close()
