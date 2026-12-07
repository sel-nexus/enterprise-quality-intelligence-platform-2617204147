"""Query persisted EQE log events."""
from pymongo.asynchronous.database import AsyncDatabase


class EqeLogRepository:
    """Read filtered events in deterministic reverse chronological order."""

    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the application database."""
        self.collection = db['eqe_events']

    async def list(self, filters: dict, limit: int, offset: int) -> tuple[list[dict], int]:
        """Return matching events and a count before pagination."""
        cursor = self.collection.find(filters).sort([('timestamp', -1), ('_id', -1)]).skip(offset).limit(limit)
        return await cursor.to_list(None), await self.collection.count_documents(filters)
