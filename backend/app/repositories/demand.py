"""Read and persist demand and capacity records in MongoDB."""
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase
from typing import List


class DemandRepository:
    """Provide bounded queries and atomic single-document updates."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the shared database."""
        self.db = db

    async def list(self, limit: int, offset: int) -> tuple[list[dict], int]:
        """Return a stable page with the total count."""
        return (await self.db.demand.find().sort('_id', 1).skip(offset).limit(limit).to_list(None),
                await self.db.demand.count_documents({}))

    async def get(self, record_id: str) -> dict | None:
        """Find a demand record by identifier."""
        return await self.db.demand.find_one({'_id': record_id})

    async def application(self, app_id: str) -> dict | None:
        """Find the referenced application."""
        return await self.db.applications.find_one({'_id': app_id})

    async def create(self, document: dict) -> dict:
        """Insert and re-query a demand record."""
        await self.db.demand.insert_one(document)
        return await self.get(document['_id'])

    async def update(self, record_id: str, fields: dict, event: dict) -> dict | None:
        """Atomically update state and append an audit event."""
        return await self.db.demand.find_one_and_update(
            {'_id': record_id}, {'$set': fields, '$push': {'history': event}},
            return_document=ReturnDocument.AFTER)

    async def capacity(self, limit: int, offset: int) -> tuple[List[dict], int]:
        """Return a bounded page of capacity snapshots."""
        coll = self.db.capacity_snapshots
        return await coll.find().sort('_id', 1).skip(offset).limit(limit).to_list(None), await coll.count_documents({})
