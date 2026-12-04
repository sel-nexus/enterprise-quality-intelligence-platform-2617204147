"""Read and update simulated platform records in MongoDB."""
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase

COLLECTIONS = {
    'agents': 'platform_agents', 'activity': 'platform_activity', 'reviews': 'platform_reviews',
    'policies': 'platform_policies', 'nodes': 'platform_nodes', 'edges': 'platform_edges',
    'test-data': 'platform_test_data', 'integrations': 'platform_integrations',
    'users': 'platform_users', 'insights': 'platform_insights',
}


class PlatformRepository:
    """Access only explicitly allowed platform collections."""
    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the application database."""
        self.db = db

    async def list(self, kind: str, limit: int, offset: int) -> tuple[list[dict], int]:
        """Fetch a stable bounded page and its collection total."""
        coll = self.db[COLLECTIONS[kind]]
        return await coll.find().sort('_id', 1).skip(offset).limit(limit).to_list(None), await coll.count_documents({})

    async def get(self, kind: str, record_id: str) -> dict | None:
        """Find one record by its string identity."""
        return await self.db[COLLECTIONS[kind]].find_one({'_id': record_id})

    async def linked(self, collection: str, record_id: str) -> dict | None:
        """Check a permitted existing application or suite reference."""
        if collection not in ('applications', 'test_suites'):
            raise ValueError('Unsupported relationship')
        return await self.db[collection].find_one({'_id': record_id})

    async def decide(self, record_id: str, event: dict) -> dict | None:
        """Atomically decide a pending review and append its audit event."""
        return await self.db.platform_reviews.find_one_and_update(
            {'_id': record_id, 'status': 'Pending'},
            {'$set': {'status': event['decision']}, '$push': {'history': event}},
            return_document=ReturnDocument.AFTER)
