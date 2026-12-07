"""Coordinate illustrative release reviews and evidence."""
from datetime import datetime, timezone
from app.repositories.quality import QualityRepository
from app.schemas.quality import DecisionInput, WaiverInput


class QualityError(Exception):
    """Describe an expected missing release or gate."""


class QualityService:
    """Expose stored sample records without calculating policy scores."""

    def __init__(self, repository: QualityRepository) -> None:
        """Bind a repository to the service."""
        self.repo = repository

    @staticmethod
    def public(record: dict) -> dict:
        """Convert the stored identifier to its public form."""
        return {'id': str(record['_id']), **{key: value for key, value in record.items() if key != '_id'}}

    async def list(self, collection: str, limit: int, offset: int, application_id: str | None = None) -> dict:
        """Return a page of stored records for an optional application."""
        items, total = await self.repo.list(collection, limit, offset, application_id)
        return {'items': [self.public(item) for item in items], 'total': total, 'limit': limit, 'offset': offset}

    async def get(self, collection: str, record_id: str) -> dict:
        """Return a record or signal that it is missing."""
        record = await self.repo.get(collection, record_id)
        if record is None:
            raise QualityError('Record not found')
        return self.public(record)

    async def release_suites(self, record_id: str, limit: int, offset: int) -> dict:
        """Return a bounded page of suites connected to an existing release."""
        release = await self.repo.get('releases', record_id)
        if release is None:
            raise QualityError('Release not found')
        items, total = await self.repo.release_suites(release, limit, offset)
        return {'items': [self.public(item) for item in items], 'total': total, 'limit': limit, 'offset': offset}

    async def review(self, record_id: str, payload: DecisionInput) -> dict:
        """Persist a human-entered review without changing the sample recommendation."""
        event = {'type': 'Review', **payload.model_dump(), 'at': datetime.now(timezone.utc).isoformat()}
        record = await self.repo.review(record_id, event)
        if record is None:
            raise QualityError('Release not found')
        return self.public(record)

    async def waive(self, record_id: str, gate_id: str, payload: WaiverInput) -> dict:
        """Persist a waiver and its reason with the gate in one write."""
        event = {'type': 'Waiver', 'gateId': gate_id, **payload.model_dump(), 'at': datetime.now(timezone.utc).isoformat()}
        record = await self.repo.waive(record_id, gate_id, event)
        if record is None:
            raise QualityError('Release or gate not found')
        return self.public(record)
