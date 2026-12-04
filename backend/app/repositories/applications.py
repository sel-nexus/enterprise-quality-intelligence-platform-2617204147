"""Read and write application documents in MongoDB."""
from typing import Any
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class ApplicationRepository:
    """Encapsulate inventory persistence and database-side counts."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the repository to the application collection."""
        self.collection = db["applications"]

    async def list(self, limit: int, offset: int) -> tuple[list[dict[str, Any]], int]:
        """Return a stable page and the total inventory size."""
        items = await self.collection.find().sort("_id", 1).skip(offset).limit(limit).to_list(None)
        return items, await self.collection.count_documents({})

    async def get(self, app_id: str) -> dict[str, Any] | None:
        """Find an application by its public identifier."""
        return await self.collection.find_one({"_id": app_id})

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
