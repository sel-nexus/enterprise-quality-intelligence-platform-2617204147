"""Read and update simulated platform records in MongoDB."""
from typing import List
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

    async def demo_role(self, role: str) -> dict | None:
        """Look up an existing demo role and its displayed access level."""
        return await self.db.profiles.find_one({'_id': role})

    async def update_user(self, record_id: str, fields: dict) -> dict | None:
        """Update only the simulated user's role and status fields."""
        return await self.db.platform_users.find_one_and_update(
            {'_id': record_id}, {'$set': fields}, return_document=ReturnDocument.AFTER)

    async def settings(self) -> List[dict]:
        """Read the fixed, bounded demonstration settings catalog."""
        return await self.db.platform_settings.find({}, {'history': 0}).sort('_id', 1).limit(100).to_list(None)

    async def setting(self, record_id: str) -> dict | None:
        """Find one configured demo setting."""
        return await self.db.platform_settings.find_one({'_id': record_id})

    async def update_setting(self, record_id: str, value: str, enabled: bool, event: dict, old: dict) -> dict | None:
        """Atomically persist a setting and its bounded audit history."""
        return await self.db.platform_settings.find_one_and_update(
            {'_id': record_id, 'value': old['value'], 'enabled': old['enabled']},
            {'$set': {'value': value, 'enabled': enabled},
             '$push': {'history': {'$each': [event], '$slice': -100}}},
            return_document=ReturnDocument.AFTER)

    async def setting_audit(self, limit: int, offset: int) -> tuple[List[dict], int]:
        """Read a bounded page of setting history, newest first."""
        pipeline = [{'$unwind': '$history'}, {'$replaceRoot': {'newRoot': '$history'}},
                    {'$sort': {'at': -1, 'eventId': -1}},
                    {'$facet': {'items': [{'$skip': offset}, {'$limit': limit}], 'count': [{'$count': 'total'}]}}]
        rows = await (await self.db.platform_settings.aggregate(pipeline)).to_list(None)
        page = rows[0] if rows else {'items': [], 'count': []}
        return page['items'], page['count'][0]['total'] if page['count'] else 0

    async def health(self) -> dict:
        """Check local Mongo reachability and sample record counts."""
        await self.db.command('ping')
        return {'database': 'reachable', 'settingsCount': await self.db.platform_settings.count_documents({}),
                'usersCount': await self.db.platform_users.count_documents({})}
