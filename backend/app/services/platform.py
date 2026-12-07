"""Coordinate fictional platform records and review decisions."""
from datetime import datetime, timezone
from uuid import uuid4
from pymongo.errors import PyMongoError
from app.repositories.platform import COLLECTIONS, PlatformRepository
from app.schemas.platform import ReviewDecision, UserUpdate, SettingUpdate

PERMISSIONS = {'View', 'Create', 'Edit', 'Delete', 'Approve', 'Waive', 'Export', 'Configure', 'Execute', 'Administer'}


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

    async def update_user(self, record_id: str, payload: UserUpdate) -> dict:
        """Persist demo role and status without granting real permissions."""
        role = await self.repo.demo_role(payload.role)
        if role is None:
            raise PlatformError('Unknown demo role', 422)
        updated = await self.repo.update_user(record_id, {
            'role': payload.role, 'status': payload.status, 'permissionLevel': role['access']})
        if updated is None:
            raise PlatformError('User not found')
        return self.public(updated)

    async def settings(self) -> dict:
        """Return the fixed catalog without embedded audit history."""
        rows = await self.repo.settings()
        return {'items': [self.public(row) for row in rows], 'total': len(rows)}

    async def update_setting(self, record_id: str, payload: SettingUpdate) -> dict:
        """Update a demo setting and retain its attributed audit event."""
        current = await self.repo.setting(record_id)
        if current is None:
            raise PlatformError('Setting not found')
        value = payload.value
        if current['category'] == 'Role & permissions':
            permissions = [part.strip() for part in value.split(',')]
            if not permissions or any(part not in PERMISSIONS for part in permissions) or len(set(permissions)) != len(permissions):
                raise PlatformError('Use unique permissions from the displayed action list', 422)
            value = ', '.join(permissions)
        event = {'eventId': uuid4().hex, 'settingId': record_id, 'name': current['name'],
                 'actor': payload.actor, 'at': datetime.now(timezone.utc).isoformat(),
                 'before': {'value': current['value'], 'enabled': current['enabled']},
                 'after': {'value': value, 'enabled': payload.enabled}}
        updated = await self.repo.update_setting(record_id, value, payload.enabled, event, current)
        if updated is None:
            raise PlatformError('Setting changed concurrently; reload and retry', 409)
        updated.pop('history', None)
        return self.public(updated)

    async def audit(self, limit: int, offset: int) -> dict:
        """Return a bounded page of self-declared configuration changes."""
        items, total = await self.repo.setting_audit(limit, offset)
        return {'items': items, 'total': total, 'limit': limit, 'offset': offset}

    async def health(self) -> dict:
        """Distinguish local database reachability from simulated integrations."""
        try:
            details = await self.repo.health()
        except PyMongoError:
            details = {'database': 'unreachable', 'settingsCount': None, 'usersCount': None}
        return {'api': 'reachable', **details, 'integrations': 'simulated; not checked',
                'scheduler': 'simulated; no worker', 'notifications': 'simulated; no delivery'}
