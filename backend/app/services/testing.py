"""Apply relationship and lifecycle rules to testing records."""
from uuid import uuid4
from pymongo.errors import DuplicateKeyError
from app.repositories.testing import TestingRepository
from app.schemas.testing import AssetInput, ScheduleInput


class TestingError(Exception):
    """Carry an expected domain failure to the HTTP boundary."""

    def __init__(self, status: int, message: str) -> None:
        """Retain a public error and its HTTP status."""
        super().__init__(message)
        self.status = status


class TestingService:
    """Coordinate validated testing operations without executing jobs."""

    def __init__(self, repository: TestingRepository) -> None:
        """Bind the service to its repository."""
        self.repo = repository

    @staticmethod
    def public(record: dict) -> dict:
        """Convert Mongo's identifier to the public representation."""
        return {"id": str(record["_id"]), **{k: v for k, v in record.items() if k not in {"_id", "name_key"}}}

    async def list(self, collection: str, limit: int, offset: int, application_id: str | None = None, suite_id: str | None = None) -> dict:
        """Return a bounded page filtered by linked identifiers."""
        query = {}
        if application_id:
            query["applicationId"] = application_id
        if suite_id:
            query["suiteId"] = suite_id
        items, total = await self.repo.list(collection, query, limit, offset)
        return {"items": [self.public(item) for item in items], "total": total, "limit": limit, "offset": offset}

    async def get(self, collection: str, record_id: str) -> dict:
        """Return a record or raise a not-found error."""
        record = await self.repo.get(collection, record_id)
        if record is None:
            raise TestingError(404, "Record not found")
        return self.public(record)

    async def validate_link(self, application_id: str, suite_id: str) -> None:
        """Require a real application and a suite belonging to it."""
        app = await self.repo.get("applications", application_id)
        suite = await self.repo.get("test_suites", suite_id)
        if not app or not suite or suite["applicationId"] != application_id:
            raise TestingError(422, "Select a suite belonging to the application.")

    async def save_schedule(self, payload: ScheduleInput, record_id: str | None = None) -> dict:
        """Create or replace the editable fields of a schedule."""
        await self.validate_link(payload.applicationId, payload.suiteId)
        fields = payload.model_dump()
        if record_id:
            result = await self.repo.update("schedules", record_id, fields)
            if not result:
                raise TestingError(404, "Schedule not found")
        else:
            result = await self.repo.insert("schedules", {"_id": f"SCH-{uuid4().hex}", **fields, "status": "Active"})
        return self.public(result)

    async def schedule_action(self, record_id: str, action: str) -> dict | None:
        """Pause, resume, disable, or delete a schedule without running it."""
        if action == "delete":
            if not await self.repo.delete("schedules", record_id):
                raise TestingError(404, "Schedule not found")
            return None
        statuses = {"pause": "Paused", "resume": "Active", "disable": "Disabled"}
        if action not in statuses:
            raise TestingError(400, "Unknown schedule action")
        result = await self.repo.update("schedules", record_id, {"status": statuses[action]})
        if not result:
            raise TestingError(404, "Schedule not found")
        return self.public(result)

    async def save_asset(self, payload: AssetInput, record_id: str | None = None) -> dict:
        """Create or edit an active asset, returning it to draft approval."""
        await self.validate_link(payload.applicationId, payload.suiteId)
        fields = payload.model_dump()
        fields.update({"name_key": payload.name.casefold(), "approval": "Draft"})
        try:
            if record_id:
                existing = await self.repo.get("test_assets", record_id)
                if not existing:
                    raise TestingError(404, "Test asset not found")
                if existing["status"] == "Retired":
                    raise TestingError(409, "Retired test assets cannot be edited")
                result = await self.repo.update("test_assets", record_id, fields, {"status": "Active"})
                if not result:
                    raise TestingError(409, "Test asset is no longer active")
            else:
                result = await self.repo.insert("test_assets", {"_id": f"TC-{uuid4().hex}", **fields, "status": "Active"})
        except DuplicateKeyError as exc:
            raise TestingError(409, "A test asset with this name already exists for this application.") from exc
        return self.public(result)

    async def asset_action(self, record_id: str, action: str) -> dict:
        """Approve, clone, or retire a known asset."""
        asset = await self.repo.get("test_assets", record_id)
        if not asset:
            raise TestingError(404, "Test asset not found")
        if action == "clone":
            payload = {key: asset[key] for key in AssetInput.model_fields}
            payload["name"] = f"{asset['name'][:95]} copy {uuid4().hex[:8]}"
            return await self.save_asset(AssetInput(**payload))
        if action not in {"approve", "retire"}:
            raise TestingError(400, "Unknown test asset action")
        fields = {"approval": "Approved"} if action == "approve" else {"status": "Retired"}
        result = await self.repo.update("test_assets", record_id, fields, {"status": "Active"})
        if not result:
            raise TestingError(409, "Test asset is retired")
        return self.public(result)
