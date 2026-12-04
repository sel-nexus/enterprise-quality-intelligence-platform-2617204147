"""Coordinate fictional demand intake and capacity reporting."""
from datetime import datetime, timezone
from uuid import uuid4
from app.repositories.demand import DemandRepository
from app.schemas.demand import ApprovalInput, IntakeInput, TriageInput


class DemandError(Exception):
    """Signal a missing demand or linked application."""


class DemandService:
    """Manage persisted records without claiming enterprise authorization."""

    def __init__(self, repository: DemandRepository) -> None:
        """Bind the data repository."""
        self.repo = repository

    @staticmethod
    def public(record: dict) -> dict:
        """Expose a string identifier without altering the document."""
        return {'id': str(record['_id']), **{k: v for k, v in record.items() if k != '_id'}}

    async def list(self, limit: int, offset: int) -> dict:
        """Return a bounded demand page."""
        items, total = await self.repo.list(limit, offset)
        return {'items': [self.public(item) for item in items], 'total': total, 'limit': limit, 'offset': offset}

    async def get(self, record_id: str) -> dict:
        """Return a stored demand or signal a missing record."""
        item = await self.repo.get(record_id)
        if item is None:
            raise DemandError('Demand not found')
        return self.public(item)

    async def create(self, payload: IntakeInput) -> dict:
        """Validate the application link and persist a new intake."""
        application = await self.repo.application(payload.applicationId)
        if application is None:
            raise DemandError('Application not found')
        now = datetime.now(timezone.utc).isoformat()
        item = {'_id': f'DEM-{uuid4().hex[:12]}', **payload.model_dump(mode='json'),
                'application': application['name'], 'status': 'New', 'approvalStatus': 'Pending',
                'committedFte': 0, 'createdAt': now,
                'history': [{'type': 'Intake', 'actor': payload.requestor, 'reason': 'Request submitted', 'at': now}]}
        return self.public(await self.repo.create(item))

    async def triage(self, record_id: str, payload: TriageInput) -> dict:
        """Record a workflow status change and audit event."""
        event = {'type': 'Triage', **payload.model_dump(), 'at': datetime.now(timezone.utc).isoformat()}
        item = await self.repo.update(record_id, {'status': payload.status}, event)
        if item is None:
            raise DemandError('Demand not found')
        return self.public(item)

    async def approve(self, record_id: str, payload: ApprovalInput) -> dict:
        """Record a mock decision, commitment, and audit event atomically."""
        event = {'type': 'Approval', **payload.model_dump(), 'at': datetime.now(timezone.utc).isoformat()}
        fields = {'approvalStatus': payload.decision, 'committedFte': payload.committedFte,
                  'status': 'Approved' if payload.decision == 'Approved' else 'In Review'}
        item = await self.repo.update(record_id, fields, event)
        if item is None:
            raise DemandError('Demand not found')
        return self.public(item)

    async def capacity(self, limit: int, offset: int) -> dict:
        """Return stored fictional forecast snapshots with bounded pagination."""
        items, total = await self.repo.capacity(limit, offset)
        return {'items': [self.public(item) for item in items], 'total': total, 'limit': limit, 'offset': offset}
