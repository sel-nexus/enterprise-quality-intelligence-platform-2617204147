"""Verify seeded inventory scale, relationships, and restart safety in MongoDB."""
import os
from uuid import uuid4

import pytest
from pymongo import AsyncMongoClient

from app.core.config import Settings
from app.main import create_app


@pytest.mark.asyncio
async def test_seed_scale_links_and_restart_preserve_existing_state():
    """Keep linked fictional history and user edits across repeated startup."""
    uri = os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017')
    name = f'eqip_seed_{uuid4().hex}'
    client = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    settings = Settings(mongodb_uri=uri, mongodb_db=name, seed_on_startup=True)
    try:
        app = create_app(settings)
        async with app.router.lifespan_context(app):
            db = client[name]
            applications = await db.applications.find().to_list(None)
            suites = await db.test_suites.find().to_list(None)
            assets = await db.test_assets.find().to_list(None)
            executions = await db.test_executions.find().to_list(None)
            assert len(applications) >= 200
            assert len(assets) >= 1000
            assert len(executions) >= 1000
            app_ids = {item['_id'] for item in applications}
            suite_apps = {item['_id']: item['applicationId'] for item in suites}
            assert {f'APP-{number}' for number in range(101, 106)} <= app_ids
            assert all(suite['applicationId'] in app_ids for suite in suites)
            assert all(item['applicationId'] in app_ids and suite_apps.get(item['suiteId']) == item['applicationId'] for item in assets + executions)
            assert all(any(item['applicationId'] == app_id for item in assets) for app_id in app_ids)
            assert all(any(item['applicationId'] == app_id for item in executions) for app_id in app_ids)
            master = await db.application_master_records.find().to_list(None)
            assert len(master) == 25
            assert all(item['applicationId'] in app_ids and (item.get('targetApplicationId') is None or item['targetApplicationId'] in app_ids) for item in master)
            assert len({item['name_key'] for item in applications}) == len(applications)
            assert len({(item['applicationId'], item['name_key']) for item in assets}) == len(assets)
            assert (await db.applications.find_one({'_id': 'APP-101'}))['name'] == 'Claims Hub'
            assert (await db.test_assets.find_one({'_id': 'TC-1000'}))['suiteId'] == 'SUITE-201'
            assert (await db.test_executions.find_one({'_id': 'EX-501'}))['suiteId'] == 'SUITE-201'
            await db.applications.update_one({'_id': 'APP-101'}, {'$set': {'owner': 'Changed owner'}})
            await db.application_master_records.update_one({'_id': 'SVC-01'}, {'$set': {'description': 'Preserved edit'}})
            await db.test_assets.update_one({'_id': assets[-1]['_id']}, {'$set': {'status': 'Retired'}})
            asset_id = assets[-1]['_id']
        restarted = create_app(settings)
        async with restarted.router.lifespan_context(restarted):
            assert await db.applications.count_documents({}) == len(applications)
            assert await db.test_suites.count_documents({}) == len(suites)
            assert await db.test_assets.count_documents({}) == len(assets)
            assert await db.test_executions.count_documents({}) == len(executions)
            assert (await db.applications.find_one({'_id': 'APP-101'}))['owner'] == 'Changed owner'
            assert await db.application_master_records.count_documents({}) == 25
            assert (await db.application_master_records.find_one({'_id': 'SVC-01'}))['description'] == 'Preserved edit'
            assert (await db.test_assets.find_one({'_id': asset_id}))['status'] == 'Retired'
    finally:
        await client.drop_database(name)
        await client.close()
