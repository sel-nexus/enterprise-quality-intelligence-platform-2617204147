"""Persist testing records in their MongoDB collections."""
from typing import Any, List
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class TestingRepository:
    """Provide bounded reads and atomic single-document writes."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the repository to the configured database."""
        self.db = db

    async def list(self, collection: str, query: dict, limit: int, offset: int, segment: str | None = None) -> tuple[list[dict], int]:
        """Read a stable page and its total count."""
        records = self.db[collection]
        if segment and segment != "All segments":
            pipeline = [
                {"$match": query},
                {"$lookup": {"from": "applications", "localField": "applicationId", "foreignField": "_id", "as": "_application"}},
                {"$match": {"_application.segment": segment}},
                {"$unset": "_application"},
                {"$facet": {"items": [{"$sort": {"_id": 1}}, {"$skip": offset}, {"$limit": limit}], "count": [{"$count": "total"}]}},
            ]
            result = await (await records.aggregate(pipeline)).to_list(None)
            return result[0]["items"], (result[0]["count"][0]["total"] if result[0]["count"] else 0)
        return (await records.find(query).sort("_id", 1).skip(offset).limit(limit).to_list(None),
                await records.count_documents(query))

    async def get(self, collection: str, record_id: str) -> dict | None:
        """Read a record by its public identifier."""
        return await self.db[collection].find_one({"_id": record_id})

    async def execution_page(self, collection: str, query: dict, limit: int, offset: int) -> tuple[List[dict], int]:
        """Read a bounded execution-specific page in deterministic order."""
        records = self.db[collection]
        sort = [("sequence", 1), ("_id", 1)] if collection == "execution_builds" else [("_id", 1)]
        items = await records.find(query).sort(sort).skip(offset).limit(limit).to_list(None)
        return items, await records.count_documents(query)

    async def result_counts(self, execution_id: str) -> dict[str, int]:
        """Count all result statuses independently of grid filters."""
        cursor = await self.db.execution_results.aggregate([
            {"$match": {"executionId": execution_id}},
            {"$group": {"_id": "$status", "count": {"$sum": 1}}},
        ])
        return {row["_id"]: row["count"] async for row in cursor}

    async def insert(self, collection: str, record: dict[str, Any]) -> dict:
        """Insert and reread the stored record."""
        await self.db[collection].insert_one(record)
        return await self.get(collection, record["_id"])

    async def update(self, collection: str, record_id: str, fields: dict, condition: dict | None = None) -> dict | None:
        """Update and return a record matching the supplied condition."""
        return await self.db[collection].find_one_and_update(
            {"_id": record_id, **(condition or {})}, {"$set": fields}, return_document=ReturnDocument.AFTER)

    async def update_asset_version(self, record_id: str, version: int | None, fields: dict, entries: List[dict]) -> dict | None:
        """Atomically write an active asset and retain only its latest snapshots."""
        condition = version if version is not None else {"$exists": False}
        return await self.db.test_assets.find_one_and_update(
            {"_id": record_id, "status": "Active", "version": condition},
            {"$set": fields, "$push": {"_asset_history": {"$each": entries, "$slice": -50}}},
            return_document=ReturnDocument.AFTER,
        )

    async def delete(self, collection: str, record_id: str) -> bool:
        """Delete a record and report whether it existed."""
        if collection == "schedules" and record_id == "SCH-1" and await self.get(collection, record_id):
            await self.db["seed_deletions"].update_one({"_id": record_id}, {"$setOnInsert": {"_id": record_id}}, upsert=True)
        return (await self.db[collection].delete_one({"_id": record_id})).deleted_count == 1
