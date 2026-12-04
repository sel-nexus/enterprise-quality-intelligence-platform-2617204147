"""Cover service branches with an isolated real MongoDB."""
import os
from uuid import uuid4
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.seed import seed_database
from app.repositories.platform import PlatformRepository
from app.schemas.platform import ReviewDecision
from app.services.platform import PlatformError, PlatformService


@pytest_asyncio.fixture
async def service():
    """Create a seeded temporary database and clean it up."""
    client = AsyncMongoClient(os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000)
    name = f'eqip_platform_service_{uuid4().hex}'
    db = client[name]
    try:
        await seed_database(db)
        yield PlatformService(PlatformRepository(db)), db
    finally:
        await client.drop_database(name)
        await client.close()


@pytest.mark.asyncio
async def test_page_detail_and_unknown_collection(service):
    manager, _ = service
    page = await manager.list('agents', 2, 1)
    assert page['total'] == 8 and len(page['items']) == 2
    assert (await manager.get('agents', page['items'][0]['id'])) == page['items'][0]
    assert (await manager.list('agents', 2, 99))['items'] == []
    with pytest.raises(PlatformError):
        await manager.list('missing', 2, 0)
    with pytest.raises(PlatformError):
        await manager.get('agents', 'missing')


@pytest.mark.asyncio
async def test_review_relationships_conflict_and_audit(service):
    manager, db = service
    payload = ReviewDecision(decision='Escalated', actor='Reviewer', reason='Needs attention')
    with pytest.raises(PlatformError, match='Review not found'):
        await manager.review('missing', payload)
    await db.platform_reviews.update_one({'_id': 'REV-01'}, {'$set': {'agentId': 'missing'}})
    with pytest.raises(PlatformError, match='Related agent'):
        await manager.review('REV-01', payload)
    await db.platform_reviews.update_one({'_id': 'REV-01'}, {'$set': {'agentId': 'AGENT-05', 'applicationId': 'missing'}})
    with pytest.raises(PlatformError, match='Related application'):
        await manager.review('REV-01', payload)
    await db.platform_reviews.update_one({'_id': 'REV-01'}, {'$set': {'applicationId': 'APP-101'}})
    record = await manager.review('REV-01', payload)
    assert record['status'] == 'Escalated' and record['history'][0]['actor'] == 'Reviewer'
    with pytest.raises(PlatformError) as failure:
        await manager.review('REV-01', payload)
    assert failure.value.status == 409
    assert len((await db.platform_reviews.find_one({'_id': 'REV-01'}))['history']) == 1
