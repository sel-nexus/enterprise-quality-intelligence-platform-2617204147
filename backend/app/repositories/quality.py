"""Persist release and governance records in MongoDB."""
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class QualityRepository:
    """Read bounded pages and atomically record release decisions."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the configured database."""
        self.db = db

    async def list(self, collection: str, limit: int, offset: int) -> tuple[list[dict], int]:
        """Read a stable page and its total."""
        records = self.db[collection]
        return await records.find({}).sort('_id', 1).skip(offset).limit(limit).to_list(None), await records.count_documents({})

    async def get(self, collection: str, record_id: str) -> dict | None:
        """Read a record by its stable identifier."""
        return await self.db[collection].find_one({'_id': record_id})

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
