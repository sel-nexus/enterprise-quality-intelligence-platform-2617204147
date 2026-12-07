"""Query persisted fictional reporting snapshots."""
from typing import List
from pymongo.asynchronous.database import AsyncDatabase


class ReportingRepository:
    """Read bounded snapshots from the shared database."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the snapshot collection."""
        self.db = db
        self.collection = db['adoption_snapshots']

    async def list(self, filters: dict, limit: int, offset: int) -> tuple[list[dict], int]:
        """Return deterministic pages and a count before pagination."""
        cursor = self.collection.find(filters).sort('_id', 1).skip(offset).limit(limit)
        return await cursor.to_list(None), await self.collection.count_documents(filters)

    async def report(self, collection: str, filters: dict, fields: List[str], limit: int, offset: int) -> tuple[List[dict], int]:
        """Read only the report's approved fields from a deterministic page."""
        records = self.db[collection]
        projection = {field: 1 for field in fields}
        cursor = records.find(filters, projection).sort('_id', 1).skip(offset).limit(limit)
        return await cursor.to_list(None), await records.count_documents(filters)
