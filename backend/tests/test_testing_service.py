"""Exercise service rules directly against isolated MongoDB."""
import os
from uuid import uuid4
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.seed import seed_database
from app.repositories.testing import TestingRepository
from app.schemas.testing import AssetInput, ScheduleInput
from app.services.testing import TestingError, TestingService


@pytest_asyncio.fixture
async def svc():
    """Create a seeded database for each service test."""
    client = AsyncMongoClient(os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000)
    name = f'eqip_testing_service_{uuid4().hex}'
    db = client[name]
    try:
        await db.test_assets.create_index([('applicationId', 1), ('name_key', 1)], unique=True)
        await seed_database(db)
        yield TestingService(TestingRepository(db))
    finally:
        await client.drop_database(name)
        await client.close()


def schedule():
    """Build a valid schedule request."""
    return ScheduleInput(name='Weekly', applicationId='APP-101', suiteId='SUITE-201', environment='QA', frequency='Weekly', time='08:30', timezone='UTC')


def asset():
    """Build a valid asset request."""
    return AssetInput(name='Coverage', applicationId='APP-101', suiteId='SUITE-201', type='API', automation='Manual', owner='Dana', priority='High', requirement='STORY-9')


@pytest.mark.asyncio
async def test_relationships_and_read_errors(svc):
    assert (await svc.get('test_suites', 'SUITE-201'))['applicationId'] == 'APP-101'
    assert (await svc.list('test_assets', 2, 1, 'APP-101'))['total'] == 4
    with pytest.raises(TestingError, match='not found'):
        await svc.get('test_suites', 'missing')
    with pytest.raises(TestingError, match='belonging'):
        await svc.validate_link('APP-101', 'SUITE-202')
    with pytest.raises(TestingError, match='belonging'):
        await svc.validate_link('missing', 'SUITE-201')


@pytest.mark.asyncio
async def test_schedule_operations_and_missing_cases(svc):
    saved = await svc.save_schedule(schedule())
    assert saved['status'] == 'Active'
    assert (await svc.schedule_action(saved['id'], 'pause'))['status'] == 'Paused'
    assert (await svc.schedule_action(saved['id'], 'resume'))['status'] == 'Active'
    assert (await svc.schedule_action(saved['id'], 'disable'))['status'] == 'Disabled'
    assert (await svc.save_schedule(schedule().model_copy(update={'name': 'Updated'}), saved['id']))['name'] == 'Updated'
    with pytest.raises(TestingError, match='Unknown'):
        await svc.schedule_action(saved['id'], 'invalid')
    await svc.schedule_action(saved['id'], 'delete')
    with pytest.raises(TestingError, match='not found'):
        await svc.schedule_action(saved['id'], 'delete')
    with pytest.raises(TestingError, match='not found'):
        await svc.save_schedule(schedule(), 'missing')


@pytest.mark.asyncio
async def test_asset_operations_and_conflicts(svc):
    saved = await svc.save_asset(asset())
    with pytest.raises(TestingError, match='already exists'):
        await svc.save_asset(asset())
    assert (await svc.asset_action(saved['id'], 'approve'))['approval'] == 'Approved'
    assert (await svc.save_asset(asset().model_copy(update={'owner': 'Robin'}), saved['id']))['approval'] == 'Draft'
    assert (await svc.asset_action(saved['id'], 'clone'))['id'] != saved['id']
    assert (await svc.asset_action(saved['id'], 'retire'))['status'] == 'Retired'
    with pytest.raises(TestingError, match='Retired'):
        await svc.save_asset(asset(), saved['id'])
    with pytest.raises(TestingError, match='retired'):
        await svc.asset_action(saved['id'], 'approve')
    with pytest.raises(TestingError, match='Unknown'):
        await svc.asset_action(saved['id'], 'unknown')
    with pytest.raises(TestingError, match='not found'):
        await svc.asset_action('missing', 'clone')
