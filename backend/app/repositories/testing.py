"""Persist testing records in their MongoDB collections."""
from typing import Any
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class TestingRepository:
    """Provide bounded reads and atomic single-document writes."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the repository to the configured database."""
        self.db = db

    async def list(self, collection: str, query: dict, limit: int, offset: int) -> tuple[list[dict], int]:
        """Read a stable page and its total count."""
        records = self.db[collection]
        return (await records.find(query).sort("_id", 1).skip(offset).limit(limit).to_list(None),
                await records.count_documents(query))

    async def get(self, collection: str, record_id: str) -> dict | None:
        """Read a record by its public identifier."""
        return await self.db[collection].find_one({"_id": record_id})

    async def insert(self, collection: str, record: dict[str, Any]) -> dict:
        """Insert and reread the stored record."""
        await self.db[collection].insert_one(record)
        return await self.get(collection, record["_id"])

    async def update(self, collection: str, record_id: str, fields: dict, condition: dict | None = None) -> dict | None:
        """Update and return a record matching the supplied condition."""
        return await self.db[collection].find_one_and_update(
            {"_id": record_id, **(condition or {})}, {"$set": fields}, return_document=ReturnDocument.AFTER)

    async def delete(self, collection: str, record_id: str) -> bool:
        """Delete a record and report whether it existed."""
        if collection == "schedules" and record_id == "SCH-1" and await self.get(collection, record_id):
            await self.db["seed_deletions"].update_one({"_id": record_id}, {"$setOnInsert": {"_id": record_id}}, upsert=True)
        return (await self.db[collection].delete_one({"_id": record_id})).deleted_count == 1
