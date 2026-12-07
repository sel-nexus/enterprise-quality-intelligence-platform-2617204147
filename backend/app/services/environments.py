"""Coordinate sample environment assessments and reservations."""
from datetime import datetime, timezone
from uuid import uuid4
from app.repositories.environments import EnvironmentRepository
from app.schemas.environments import AssociationInput, ReadinessInput, ReservationInput


class EnvironmentError(Exception):
    """Carry an expected HTTP error for an environment operation."""
    def __init__(self, status: int, message: str) -> None:
        """Record the public status and explanation."""
        self.status = status
        super().__init__(message)


class EnvironmentService:
    """Manage fictional records without connecting to enterprise systems."""
    def __init__(self, repo: EnvironmentRepository) -> None:
        """Bind the repository."""
        self.repo = repo

    @staticmethod
    def public(record: dict) -> dict:
        """Expose the stable identifier without Mongo's internal key."""
        return {'id': record['_id'], **{k: v for k, v in record.items() if k != '_id'}}

    async def resolve(self, records: list[dict]) -> list[dict]:
        """Expose only existing, matching related records as links."""
        apps, releases = await self.repo.related(records)
        result = []
        for record in records:
            app = apps.get(record.get('applicationId'))
            release = releases.get(record.get('releaseId'))
            if not app or not release or release.get('applicationId') != app['_id']:
                release = None
            item = self.public(record)
            item['linkedApplication'] = {'id': app['_id'], 'name': app['name']} if app else None
            item['linkedRelease'] = ({'id': release['_id'], 'name': release['name'],
                                      'deploymentStatus': release.get('deploymentStatus', 'Not recorded')}
                                     if release else None)
            result.append(item)
        return result

    async def associate(self, record_id: str, payload: AssociationInput) -> dict:
        """Validate references before replacing an environment's association."""
        if await self.repo.get(record_id) is None:
            raise EnvironmentError(404, 'Environment not found')
        apps, releases = await self.repo.related([payload.model_dump()])
        app = apps.get(payload.applicationId)
        if not app:
            raise EnvironmentError(404, 'Application not found')
        release = releases.get(payload.releaseId) if payload.releaseId else None
        if payload.releaseId and not release:
            raise EnvironmentError(404, 'Release not found')
        if release and release.get('applicationId') != app['_id']:
            raise EnvironmentError(422, 'Release does not belong to application')
        fields = {'applicationId': app['_id'], 'application': app['name'],
                  'releaseId': release['_id'] if release else None,
                  'currentRelease': release['name'] if release else 'Not linked'}
        record = await self.repo.association(record_id, fields)
        if record is None:
            raise EnvironmentError(404, 'Environment not found')
        return (await self.resolve([record]))[0]

    async def list(self, filters: dict, limit: int, offset: int) -> dict:
        """Return a filtered, bounded page."""
        items, total = await self.repo.list({k: v for k, v in filters.items() if v}, limit, offset)
        return {'items': await self.resolve(items), 'total': total, 'limit': limit, 'offset': offset}

    async def get(self, record_id: str) -> dict:
        """Return one environment or a not-found error."""
        record = await self.repo.get(record_id)
        if record is None:
            raise EnvironmentError(404, 'Environment not found')
        return (await self.resolve([record]))[0]

    async def reserve(self, record_id: str, payload: ReservationInput) -> dict:
        """Create a reservation only if its window is available."""
        event = {'id': f'RESV-{uuid4().hex}', 'actor': payload.actor, 'purpose': payload.purpose,
                 'start': payload.start.isoformat(timespec='microseconds'), 'end': payload.end.isoformat(timespec='microseconds'),
                 'recordedAt': datetime.now(timezone.utc).isoformat(), 'identity': 'Self-declared demo identity'}
        record = await self.repo.reserve(record_id, event)
        if record is None:
            await self.get(record_id)
            raise EnvironmentError(409, 'Reservation conflicts, environment is not ready, or reservation limit reached')
        return (await self.resolve([record]))[0]

    async def assess(self, record_id: str, payload: ReadinessInput) -> dict:
        """Record a manual readiness assessment and its mock actor."""
        event = {**payload.model_dump(), 'at': datetime.now(timezone.utc).isoformat(), 'identity': 'Self-declared demo identity'}
        record = await self.repo.assess(record_id, event)
        if record is None:
            raise EnvironmentError(404, 'Environment not found')
        return (await self.resolve([record]))[0]
