"""Persist release and governance records in MongoDB."""
from typing import List
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class QualityRepository:
    """Read bounded pages and atomically record release decisions."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the configured database."""
        self.db = db

    async def list(self, collection: str, limit: int, offset: int, application_id: str | None = None) -> tuple[list[dict], int]:
        """Read a stable page and its total, optionally scoped to an application."""
        records = self.db[collection]
        query = {'applicationId': application_id} if application_id else {}
        return await records.find(query).sort('_id', 1).skip(offset).limit(limit).to_list(None), await records.count_documents(query)

    async def get(self, collection: str, record_id: str) -> dict | None:
        """Read a record by its stable identifier."""
        return await self.db[collection].find_one({'_id': record_id})

    async def release_suites(self, release: dict, limit: int, offset: int) -> tuple[List[dict], int]:
        """Read matching reference and legacy suites once, within the release application."""
        links = [{'releaseId': release['_id']}]
        if release.get('suiteId'):
            links.append({'_id': release['suiteId'], '$or': [{'releaseId': {'$exists': False}}, {'releaseId': None}, {'releaseId': release['_id']}]})
        query = {'applicationId': release['applicationId'], '$or': links}
        records = self.db.test_suites
        return await records.find(query).sort('_id', 1).skip(offset).limit(limit).to_list(None), await records.count_documents(query)

    async def review(self, record_id: str, event: dict) -> dict | None:
        """Store the current review and append its audit event atomically."""
        return await self.db.releases.find_one_and_update(
            {'_id': record_id}, {'$set': {'reviewStatus': event['decision']}, '$push': {'history': event}},
            return_document=ReturnDocument.AFTER)

    async def waive(self, record_id: str, gate_id: str, event: dict) -> dict | None:
        """Store a gate waiver and append its audit event atomically."""
        return await self.db.releases.find_one_and_update(
            {'_id': record_id, 'gates.id': gate_id},
            {'$set': {'gates.$.status': 'Waived'}, '$push': {'history': event}},
            return_document=ReturnDocument.AFTER)
