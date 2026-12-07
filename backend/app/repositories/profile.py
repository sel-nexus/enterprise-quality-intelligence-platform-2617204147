"""Read and update fictional persona profiles in MongoDB."""
from pymongo import ReturnDocument
from pymongo.asynchronous.database import AsyncDatabase


class ProfileRepository:
    """Persist each persona's bounded settings in one document."""
    def __init__(self, db: AsyncDatabase) -> None:
        """Bind the shared database."""
        self.db = db
        self.collection = db['profiles']

    async def get(self, persona: str) -> dict | None:
        """Read a single profile by the demo persona key."""
        return await self.collection.find_one({'_id': persona})

    async def save(self, persona: str, preferences: dict) -> dict | None:
        """Atomically replace only the preferences of an existing profile."""
        return await self.collection.find_one_and_update(
            {'_id': persona}, {'$set': {'preferences': preferences}}, return_document=ReturnDocument.AFTER)

    async def applications_exist(self, ids: list[str]) -> bool:
        """Check that each favorite refers to a stored application."""
        return await self.db['applications'].count_documents({'_id': {'$in': ids}}) == len(ids)
