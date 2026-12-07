"""Read and write application documents in MongoDB."""
from typing import Any
import builtins
import re
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class ApplicationRepository:
    """Encapsulate inventory persistence and database-side counts."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the repository to the application collection."""
        self.collection = db["applications"]
        self.master = db["application_master_records"]

    async def list(self, limit: int, offset: int) -> tuple[list[dict[str, Any]], int]:
        """Return a stable page and the total inventory size."""
        items = await self.collection.find().sort("_id", 1).skip(offset).limit(limit).to_list(None)
        return items, await self.collection.count_documents({})

    async def get(self, app_id: str) -> dict[str, Any] | None:
        """Find an application by its public identifier."""
        return await self.collection.find_one({"_id": app_id})

    async def list_master(self, kind: str, limit: int, offset: int, app_id: str | None,
                          segment: str | None, search: str | None) -> tuple[builtins.list[dict[str, Any]], int]:
        """Join valid application references before filtering and paging catalog records."""
        match: dict[str, Any] = {"kind": kind}
        if app_id:
            match["applicationId"] = app_id
        pipeline: list[dict[str, Any]] = [
            {"$match": match},
            {"$lookup": {"from": "applications", "localField": "applicationId", "foreignField": "_id", "as": "app"}},
            {"$unwind": "$app"},
            {"$lookup": {"from": "applications", "localField": "targetApplicationId", "foreignField": "_id", "as": "target"}},
            {"$match": {"$or": [{"kind": {"$ne": "dependencies"}}, {"target.0": {"$exists": True}}]}},
            {"$set": {"application": "$app.name", "segment": "$app.segment", "targetApplication": {"$arrayElemAt": ["$target.name", 0]}}},
        ]
        filters: dict[str, Any] = {}
        if segment:
            filters["segment"] = segment
        if search:
            regex = {"$regex": re.escape(search), "$options": "i"}
            filters["$or"] = [{field: regex} for field in ("_id", "name", "description", "category", "email", "application", "applicationId", "targetApplication")]
        if filters:
            pipeline.append({"$match": filters})
        pipeline.extend([
            {"$sort": {"_id": 1}},
            {"$facet": {"items": [{"$skip": offset}, {"$limit": limit}, {"$project": {"app": 0, "target": 0}}], "count": [{"$count": "total"}]}},
        ])
        result = await (await self.master.aggregate(pipeline)).to_list(1)
        page = result[0]
        return page["items"], page["count"][0]["total"] if page["count"] else 0

    async def create(self, document: dict[str, Any]) -> dict[str, Any]:
        """Insert and reread the application."""
        await self.collection.insert_one(document)
        return await self.get(document["_id"])

    async def update(self, app_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
        """Atomically update and return the stored application."""
        return await self.collection.find_one_and_update({"_id": app_id}, {"$set": fields}, return_document=ReturnDocument.AFTER)

    async def counts(self) -> dict[str, int]:
        """Count inventory categories using the stored records."""
        return {
            "total_applications": await self.collection.count_documents({}),
            "high_criticality": await self.collection.count_documents({"criticality": "High"}),
            "in_production": await self.collection.count_documents({"lifecycle": "Production"}),
            "below_quality_70": await self.collection.count_documents({"score": {"$gt": 0, "$lt": 70}}),
        }
