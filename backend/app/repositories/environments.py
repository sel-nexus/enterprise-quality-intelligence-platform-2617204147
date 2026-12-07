"""Persist environment inventory and atomic reservation decisions."""
from typing import List
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class EnvironmentRepository:
    """Access bounded environment pages and single-document mutations."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the application database."""
        self.collection = db['environments']
        self.db = db

    async def list(self, query: dict, limit: int, offset: int) -> tuple[list[dict], int]:
        """Read a deterministic page and matching count."""
        items = await self.collection.find(query).sort('_id', 1).skip(offset).limit(limit).to_list(None)
        return items, await self.collection.count_documents(query)

    async def get(self, record_id: str) -> dict | None:
        """Find an environment by its stable identifier."""
        return await self.collection.find_one({'_id': record_id})

    async def related(self, records: List[dict]) -> tuple[dict, dict]:
        """Resolve referenced identities in bounded batches."""
        apps = {r.get('applicationId') for r in records if r.get('applicationId')}
        releases = {r.get('releaseId') for r in records if r.get('releaseId')}
        app_docs = await self.db.applications.find({'_id': {'$in': list(apps)}}).to_list(None)
        release_docs = await self.db.releases.find({'_id': {'$in': list(releases)}}).to_list(None)
        return ({r['_id']: r for r in app_docs}, {r['_id']: r for r in release_docs})

    async def association(self, record_id: str, fields: dict) -> dict | None:
        """Replace the selected identities in one environment document."""
        return await self.collection.find_one_and_update(
            {'_id': record_id}, {'$set': fields}, return_document=ReturnDocument.AFTER)

    async def reserve(self, record_id: str, event: dict) -> dict | None:
        """Atomically reject overlapping windows and unavailable environments."""
        query = {'_id': record_id, 'availability': 'Available', 'readiness': 'Ready',
                 'reservations': {'$not': {'$elemMatch': {'start': {'$lt': event['end']}, 'end': {'$gt': event['start']}}}},
                 'reservations.99': {'$exists': False}}
        return await self.collection.find_one_and_update(query, {'$push': {'reservations': event}}, return_document=ReturnDocument.AFTER)

    async def assess(self, record_id: str, event: dict) -> dict | None:
        """Atomically store the latest assessment and a bounded audit history."""
        fields = {key: event[key] for key in ('availability', 'health', 'dataRefreshStatus', 'readiness')}
        return await self.collection.find_one_and_update(
            {'_id': record_id}, {'$set': fields, '$push': {'history': {'$each': [event], '$slice': -100}}},
            return_document=ReturnDocument.AFTER)
