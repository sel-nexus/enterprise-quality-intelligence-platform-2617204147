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
    db = svc.repo.db
    record_id = saved['id']
    assert saved['status'] == 'Active'
    assert (await db.schedules.find_one({'_id': record_id}))['status'] == 'Active'
    assert (await svc.schedule_action(saved['id'], 'pause'))['status'] == 'Paused'
    assert (await db.schedules.find_one({'_id': record_id}))['status'] == 'Paused'
    assert (await svc.schedule_action(saved['id'], 'resume'))['status'] == 'Active'
    assert (await db.schedules.find_one({'_id': record_id}))['status'] == 'Active'
    assert (await svc.schedule_action(saved['id'], 'disable'))['status'] == 'Disabled'
    assert (await db.schedules.find_one({'_id': record_id}))['status'] == 'Disabled'
    assert (await svc.save_schedule(schedule().model_copy(update={'name': 'Updated'}), saved['id']))['name'] == 'Updated'
    stored = await db.schedules.find_one({'_id': record_id})
    assert stored['name'] == 'Updated' and stored['status'] == 'Disabled'
    with pytest.raises(TestingError, match='Unknown'):
        await svc.schedule_action(saved['id'], 'invalid')
    assert await db.schedules.find_one({'_id': record_id}) == stored
    with pytest.raises(TestingError, match='belonging'):
        await svc.save_schedule(schedule().model_copy(update={'suiteId': 'SUITE-202'}), record_id)
    assert await db.schedules.find_one({'_id': record_id}) == stored
    await svc.schedule_action(saved['id'], 'delete')
    assert await db.schedules.find_one({'_id': record_id}) is None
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


@pytest.mark.asyncio
async def test_edit_rejects_asset_retired_after_read_without_changing_record(svc, monkeypatch):
    saved = await svc.save_asset(asset())
    asset_id = saved['id']
    await svc.asset_action(asset_id, 'approve')
    db = svc.repo.db
    original = await db.test_assets.find_one({'_id': asset_id})
    assert original['status'] == 'Active' and original['approval'] == 'Approved'
    real_get = svc.repo.get
    observed = []

    async def get_with_concurrent_retirement(collection, record_id):
        record = await real_get(collection, record_id)
        if collection == 'test_assets' and record_id == asset_id:
            assert record['status'] == 'Active'
            retired = await db.test_assets.update_one(
                {'_id': asset_id, 'status': 'Active'}, {'$set': {'status': 'Retired'}})
            assert retired.modified_count == 1
            observed.append(record)
        return record

    monkeypatch.setattr(svc.repo, 'get', get_with_concurrent_retirement)
    changes = asset().model_copy(update={'name': 'Changed coverage', 'owner': 'Robin'})
    with pytest.raises(TestingError, match='Test asset is no longer active') as error:
        await svc.save_asset(changes, asset_id)
    assert error.value.status == 409
    assert len(observed) == 1 and observed[0] == original
    assert await db.test_assets.find_one({'_id': asset_id}) == {**original, 'status': 'Retired'}


@pytest.mark.asyncio
async def test_edit_missing_and_retired_assets_preserves_stored_records(svc):
    db = svc.repo.db
    saved = await svc.save_asset(asset())
    asset_id = saved['id']
    await svc.asset_action(asset_id, 'approve')
    await svc.asset_action(asset_id, 'retire')
    retired = await db.test_assets.find_one({'_id': asset_id})
    assert retired['status'] == 'Retired' and retired['approval'] == 'Approved'
    changes = asset().model_copy(update={'name': 'Changed coverage', 'owner': 'Robin'})

    with pytest.raises(TestingError, match='Test asset not found') as missing:
        await svc.save_asset(changes, 'missing')
    assert missing.value.status == 404
    assert await db.test_assets.find_one({'_id': 'missing'}) is None

    with pytest.raises(TestingError, match='Retired test assets cannot be edited') as conflict:
        await svc.save_asset(changes, asset_id)
    assert conflict.value.status == 409
    assert await db.test_assets.find_one({'_id': asset_id}) == retired

    with pytest.raises(TestingError, match='Test asset is retired') as action_conflict:
        await svc.asset_action(asset_id, 'approve')
    assert action_conflict.value.status == 409
    assert await db.test_assets.find_one({'_id': asset_id}) == retired


@pytest.mark.asyncio
async def test_service_writes_are_persisted_and_requeried(svc):
    db = svc.repo.db
    created = await svc.save_asset(asset())
    asset_id = created['id']
    assert (await db.test_assets.find_one({'_id': asset_id}))['approval'] == 'Draft'
    await svc.asset_action(asset_id, 'approve')
    assert (await db.test_assets.find_one({'_id': asset_id}))['approval'] == 'Approved'
    await svc.save_asset(asset().model_copy(update={'owner': 'Robin'}), asset_id)
    stored = await db.test_assets.find_one({'_id': asset_id})
    assert stored['owner'] == 'Robin' and stored['approval'] == 'Draft'
    clone = await svc.asset_action(asset_id, 'clone')
    assert (await db.test_assets.find_one({'_id': clone['id']}))['applicationId'] == 'APP-101'
    await svc.asset_action(asset_id, 'retire')
    assert (await db.test_assets.find_one({'_id': asset_id}))['status'] == 'Retired'
    with pytest.raises(TestingError, match='Retired'):
        await svc.save_asset(asset(), asset_id)
    assert (await db.test_assets.find_one({'_id': asset_id}))['status'] == 'Retired'

    saved = await svc.save_schedule(schedule())
    await svc.schedule_action(saved['id'], 'pause')
    assert (await db.schedules.find_one({'_id': saved['id']}))['status'] == 'Paused'
    await svc.schedule_action(saved['id'], 'delete')
    assert await db.schedules.find_one({'_id': saved['id']}) is None
