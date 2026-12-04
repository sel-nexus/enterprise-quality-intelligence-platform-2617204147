"""Coordinate fictional platform records and review decisions."""
from datetime import datetime, timezone
from app.repositories.platform import COLLECTIONS, PlatformRepository
from app.schemas.platform import ReviewDecision


class PlatformError(Exception):
    """Represent a missing or conflicting platform record."""
    def __init__(self, message: str, status: int = 404) -> None:
        """Retain a safe message and HTTP status."""
        super().__init__(message)
        self.status = status


class PlatformService:
    """Provide bounded reads and auditable mock decisions."""
    def __init__(self, repository: PlatformRepository) -> None:
        """Bind the persistent data source."""
        self.repo = repository

    @staticmethod
    def public(record: dict) -> dict:
        """Convert the persistent identifier to the public field."""
        return {'id': str(record['_id']), **{k: v for k, v in record.items() if k != '_id'}}

    @staticmethod
    def validate_kind(kind: str) -> None:
        """Reject unknown collection names before querying MongoDB."""
        if kind not in COLLECTIONS:
            raise PlatformError('Platform collection not found')

    async def list(self, kind: str, limit: int, offset: int) -> dict:
        """Return one bounded collection page."""
        self.validate_kind(kind)
        rows, total = await self.repo.list(kind, limit, offset)
        return {'items': [self.public(row) for row in rows], 'total': total, 'limit': limit, 'offset': offset}

    async def get(self, kind: str, record_id: str) -> dict:
        """Return a platform record or a clear missing-record error."""
        self.validate_kind(kind)
        item = await self.repo.get(kind, record_id)
        if item is None:
            raise PlatformError('Platform record not found')
        return self.public(item)

    async def review(self, record_id: str, payload: ReviewDecision) -> dict:
        """Validate linked context and atomically save a pending decision."""
        record = await self.repo.get('reviews', record_id)
        if record is None:
            raise PlatformError('Review not found')
        if not await self.repo.get('agents', record['agentId']):
            raise PlatformError('Related agent not found')
        if not await self.repo.linked('applications', record['applicationId']):
            raise PlatformError('Related application not found')
        if record['status'] != 'Pending':
            raise PlatformError('Review has already been decided', 409)
        event = {**payload.model_dump(), 'at': datetime.now(timezone.utc).isoformat()}
        updated = await self.repo.decide(record_id, event)
        if updated is None:
            raise PlatformError('Review has already been decided', 409)
        return self.public(updated)
