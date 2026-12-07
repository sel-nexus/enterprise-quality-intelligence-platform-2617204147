"""Verify quality service behavior against a real isolated Mongo database."""
import os
from datetime import datetime, timezone
from uuid import uuid4
import pytest
import pytest_asyncio
from bson import ObjectId
from pymongo import AsyncMongoClient
from app.core.seed import seed_database
from app.repositories.quality import QualityRepository
from app.schemas.quality import DecisionInput, WaiverInput
from app.services.quality import QualityError, QualityService


@pytest.mark.asyncio
async def test_service_records_decisions_and_missing_records():
    client = AsyncMongoClient(os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000)
    name = f'eqip_quality_service_{uuid4().hex}'
    try:
        db = client[name]
        await seed_database(db)
        service = QualityService(QualityRepository(db))
        page = await service.list('releases', 1, 1)
        assert page['total'] == 5 and page['items'][0]['id'] == 'REL-302'
        updated = await service.review('REL-301', DecisionInput(reviewer='Dana', reason='Reviewed evidence', decision='Changes Requested'))
        assert updated['reviewStatus'] == 'Changes Requested' and updated['history'][0]['reason'] == 'Reviewed evidence'
        updated = await service.waive('REL-301', 'GATE-14', WaiverInput(reviewer='Dana', reason='Accepted exception'))
        assert updated['gates'][13]['status'] == 'Waived' and len(updated['history']) == 2
        assert (await service.get('releases', 'REL-301'))['recommendation'] == 'Ready with Risk'
        with pytest.raises(QualityError):
            await service.get('releases', 'missing')
        with pytest.raises(QualityError):
            await service.review('missing', DecisionInput(reviewer='Dana', reason='Reviewed', decision='Approved'))
        with pytest.raises(QualityError):
            await service.waive('REL-301', 'missing', WaiverInput(reviewer='Dana', reason='Exception'))
    finally:
        await client.drop_database(name)
        await client.close()


@pytest_asyncio.fixture
async def quality_service():
    client = AsyncMongoClient(os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000)
    name = f'eqip_quality_service_{uuid4().hex}'
    try:
        db = client[name]
        await seed_database(db)
        yield QualityService(QualityRepository(db)), db
    finally:
        await client.drop_database(name)
        await client.close()


def test_public_converts_identifier_without_mutating_record():
    identifier = ObjectId()
    record = {'_id': identifier, 'name': 'Release'}
    assert QualityService.public(record) == {'id': str(identifier), 'name': 'Release'}
    assert record == {'_id': identifier, 'name': 'Release'}


@pytest.mark.asyncio
async def test_list_returns_stable_pages_and_empty_page(quality_service):
    service, _ = quality_service
    page = await service.list('governance_procedures', 2, 1)
    assert [item['id'] for item in page['items']] == ['PROC-02', 'PROC-03']
    assert (page['total'], page['limit'], page['offset']) == (5, 2, 1)
    assert all('_id' not in item for item in page['items'])
    assert await service.list('governance_procedures', 2, 5) == {
        'items': [], 'total': 5, 'limit': 2, 'offset': 5,
    }


@pytest.mark.asyncio
@pytest.mark.parametrize('collection,record_id', [
    ('releases', 'REL-301'), ('governance_procedures', 'PROC-01'),
])
async def test_get_returns_public_record_and_rejects_missing(quality_service, collection, record_id):
    service, _ = quality_service
    record = await service.get(collection, record_id)
    assert record['id'] == record_id and '_id' not in record
    with pytest.raises(QualityError, match='^Record not found$'):
        await service.get(collection, 'missing')


@pytest.mark.asyncio
async def test_release_suites_returns_bounded_stable_pages_and_missing_release(quality_service):
    service, db = quality_service
    await db.releases.insert_one({'_id': 'REL-TEST', 'applicationId': 'APP-TEST', 'suiteId': 'SUITE-A'})
    await db.test_suites.insert_many([
        {'_id': 'SUITE-A', 'applicationId': 'APP-TEST', 'name': 'Legacy'},
        {'_id': 'SUITE-B', 'applicationId': 'APP-TEST', 'releaseId': 'REL-TEST', 'name': 'Linked'},
        {'_id': 'SUITE-C', 'applicationId': 'APP-TEST', 'releaseId': 'REL-TEST', 'name': 'Later'},
        {'_id': 'SUITE-D', 'applicationId': 'OTHER', 'releaseId': 'REL-TEST'},
        {'_id': 'SUITE-E', 'applicationId': 'APP-TEST', 'releaseId': 'OTHER'},
    ])
    first = await service.release_suites('REL-TEST', 2, 0)
    assert [item['id'] for item in first['items']] == ['SUITE-A', 'SUITE-B']
    assert all('_id' not in item for item in first['items'])
    assert (first['total'], first['limit'], first['offset']) == (3, 2, 0)
    last = await service.release_suites('REL-TEST', 2, 2)
    assert [item['id'] for item in last['items']] == ['SUITE-C']
    assert (last['total'], last['limit'], last['offset']) == (3, 2, 2)
    assert await service.release_suites('REL-TEST', 2, 3) == {'items': [], 'total': 3, 'limit': 2, 'offset': 3}
    with pytest.raises(QualityError, match='^Release not found$'):
        await service.release_suites('missing', 2, 0)


@pytest.mark.asyncio
async def test_review_transitions_and_persists_audit_without_changing_recommendation(quality_service):
    service, db = quality_service
    before = await service.get('releases', 'REL-301')
    assert before['reviewStatus'] == 'Pending' and before['history'] == []
    first = await service.review('REL-301', DecisionInput(reviewer='Dana', reason='Evidence reviewed', decision='Approved'))
    assert first['reviewStatus'] == 'Approved'
    second = await service.review('REL-301', DecisionInput(reviewer='Lee', reason='New evidence', decision='Changes Requested'))
    assert second['reviewStatus'] == 'Changes Requested'
    assert second['recommendation'] == before['recommendation']
    assert second['gates'] == before['gates']
    assert [(event['type'], event['reviewer'], event['reason'], event['decision']) for event in second['history']] == [
        ('Review', 'Dana', 'Evidence reviewed', 'Approved'),
        ('Review', 'Lee', 'New evidence', 'Changes Requested'),
    ]
    for event in second['history']:
        assert datetime.fromisoformat(event['at']).utcoffset() == timezone.utc.utcoffset(None)
    stored = await db.releases.find_one({'_id': 'REL-301'})
    assert stored['reviewStatus'] == second['reviewStatus'] and stored['history'] == second['history']


@pytest.mark.asyncio
async def test_review_missing_release_does_not_write(quality_service):
    service, db = quality_service
    before = await db.releases.find_one({'_id': 'REL-301'})
    with pytest.raises(QualityError, match='^Release not found$'):
        await service.review('missing', DecisionInput(reviewer='Dana', reason='Reviewed', decision='Approved'))
    assert await db.releases.find_one({'_id': 'missing'}) is None
    assert await db.releases.find_one({'_id': 'REL-301'}) == before


@pytest.mark.asyncio
async def test_waiver_changes_only_target_gate_and_persists_audit(quality_service):
    service, db = quality_service
    before = await service.get('releases', 'REL-301')
    assert before['gates'][13]['id'] == 'GATE-14' and before['gates'][13]['status'] == 'Warning'
    updated = await service.waive('REL-301', 'GATE-14', WaiverInput(reviewer='Dana', reason='Accepted exception'))
    assert updated['gates'][13] == {**before['gates'][13], 'status': 'Waived'}
    assert updated['gates'][:13] == before['gates'][:13]
    assert updated['gates'][14:] == before['gates'][14:]
    assert updated['recommendation'] == before['recommendation'] and updated['reviewStatus'] == before['reviewStatus']
    assert len(updated['history']) == 1
    event = updated['history'][0]
    assert {key: event[key] for key in ('type', 'gateId', 'reviewer', 'reason')} == {
        'type': 'Waiver', 'gateId': 'GATE-14', 'reviewer': 'Dana', 'reason': 'Accepted exception',
    }
    assert datetime.fromisoformat(event['at']).utcoffset() == timezone.utc.utcoffset(None)
    stored = await db.releases.find_one({'_id': 'REL-301'})
    assert stored['gates'] == updated['gates'] and stored['history'] == updated['history']


@pytest.mark.asyncio
@pytest.mark.parametrize('release_id,gate_id', [
    ('missing', 'GATE-14'), ('REL-301', 'missing'), ('REL-301', 'GATE-99'),
])
async def test_waiver_missing_release_or_invalid_gate_leaves_state_unchanged(quality_service, release_id, gate_id):
    service, db = quality_service
    before = await db.releases.find_one({'_id': 'REL-301'})
    with pytest.raises(QualityError, match='^Release or gate not found$'):
        await service.waive(release_id, gate_id, WaiverInput(reviewer='Dana', reason='Accepted exception'))
    assert await db.releases.find_one({'_id': 'REL-301'}) == before
    assert await db.releases.find_one({'_id': 'missing'}) is None
