"""Apply relationship and lifecycle rules to testing records."""
import csv
import io
import json
import re
from datetime import datetime, timezone
from uuid import uuid4
from pydantic import ValidationError
from pymongo.errors import DuplicateKeyError
from app.repositories.testing import TestingRepository
from app.schemas.testing import AssetInput, ScheduleInput, SuiteInput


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
        return {"id": str(record["_id"]), **{k: v for k, v in record.items() if k not in {"_id", "name_key", "_asset_history"}}}

    async def list(self, collection: str, limit: int, offset: int, application_id: str | None = None, suite_id: str | None = None, search: str | None = None, status: str | None = None, segment: str | None = None) -> dict:
        """Return a bounded page filtered by linked identifiers and inventory fields."""
        query = {}
        if application_id:
            query["applicationId"] = application_id
        if suite_id:
            query["suiteId"] = suite_id
        if status:
            query["status"] = status
        if search and search.strip():
            pattern = re.escape(search.strip())
            fields = ("_id", "title", "name", "owner", "severity", "framework", "details")
            query["$or"] = [{field: {"$regex": pattern, "$options": "i"}} for field in fields]
        items, total = await self.repo.list(collection, query, limit, offset, segment)
        return {"items": [self.public(item) for item in items], "total": total, "limit": limit, "offset": offset}

    async def get(self, collection: str, record_id: str) -> dict:
        """Return a record or raise a not-found error."""
        record = await self.repo.get(collection, record_id)
        if record is None:
            raise TestingError(404, "Record not found")
        return self.public(record)

    async def execution_records(self, execution_id: str, collection: str, limit: int, offset: int,
                                status: str | None = None, analysis: str | None = None, search: str | None = None) -> dict:
        """Return persisted results or history for an existing execution."""
        await self.get("test_executions", execution_id)
        query = {"executionId": execution_id}
        if status:
            query["status"] = status
        if analysis:
            query["analysis"] = analysis
        if search and search.strip():
            pattern = re.escape(search.strip())
            query["$or"] = [{field: {"$regex": pattern, "$options": "i"}} for field in ("testKey", "summary", "errorDescription")]
        items, total = await self.repo.execution_page(collection, query, limit, offset)
        page = {"items": [self.public(item) for item in items], "total": total, "limit": limit, "offset": offset}
        if collection == "execution_results":
            page["counts"] = await self.repo.result_counts(execution_id)
        return page

    async def create_suite(self, payload: SuiteInput) -> dict:
        """Persist a draft suite after validating its application and optional release."""
        if not await self.repo.get("applications", payload.applicationId):
            raise TestingError(404, "Application not found")
        release = None
        if payload.releaseId:
            release = await self.repo.get("releases", payload.releaseId)
            if not release:
                raise TestingError(404, "Release not found")
            if release.get("applicationId") != payload.applicationId:
                raise TestingError(422, "Select a release belonging to the application.")
        fields = payload.model_dump()
        fields["release"] = release["name"] if release else "Not linked"
        result = await self.repo.insert("test_suites", {
            "_id": f"SUITE-{uuid4().hex}", **fields, "approval": "Draft"})
        return self.public(result)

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

    @staticmethod
    def asset_snapshot(asset: dict, version: int, action: str, at: str | None) -> dict:
        """Capture editable and lifecycle fields without claiming an authenticated actor."""
        keys = (*AssetInput.model_fields, "status", "approval")
        return {"version": version, "action": action, "at": at, "actor": "Demo (unverified)",
                "snapshot": {key: asset.get(key) for key in keys}}

    async def asset_history(self, record_id: str) -> dict:
        """Return retained snapshots, including the current state of legacy assets."""
        asset = await self.repo.get("test_assets", record_id)
        if not asset:
            raise TestingError(404, "Test asset not found")
        history = asset.get("_asset_history") or [self.asset_snapshot(asset, 0, "baseline", None)]
        return {"items": list(reversed(history)), "retention": 50}

    async def import_assets(self, fmt: str, content: str) -> dict:
        """Validate each bounded import entry and create only nonconflicting assets."""
        try:
            if fmt == "json":
                rows = json.loads(content)
                if not isinstance(rows, list):
                    raise TestingError(422, "JSON must be an array of asset objects.")
            else:
                reader = csv.reader(io.StringIO(content, newline=""), strict=True)
                header = next(reader, [])
                if not header or len(header) != len(set(header)) or set(header) != set(AssetInput.model_fields):
                    raise TestingError(422, "CSV headers must contain each asset field exactly once.")
                rows = []
                for row in reader:
                    rows.append(dict(zip(header, row)) if len(row) == len(header) else None)
                    if len(rows) > 200:
                        raise TestingError(422, "Import is limited to 200 entries.")
        except (ValueError, csv.Error, RecursionError) as exc:
            raise TestingError(422, "Invalid import document.") from exc
        if not rows or len(rows) > 200:
            raise TestingError(422, "Import must contain 1 to 200 entries.")
        results = []
        for index, row in enumerate(rows, 1):
            try:
                payload = AssetInput.model_validate(row)
                saved = await self.save_asset(payload, action="import")
                results.append({"entry": index, "status": "created", "id": saved["id"], "name": saved["name"]})
            except ValidationError as exc:
                messages = [f"{'.'.join(str(part) for part in error['loc']) or 'entry'}: {error['msg']}" for error in exc.errors(include_input=False, include_url=False)]
                results.append({"entry": index, "status": "invalid", "message": "; ".join(messages)})
            except TestingError as exc:
                results.append({"entry": index, "status": "conflict" if exc.status == 409 else "invalid", "message": str(exc)})
        return {"results": results, "created": sum(item["status"] == "created" for item in results)}

    async def save_asset(self, payload: AssetInput, record_id: str | None = None, action: str = "create") -> dict:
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
                version = existing.get("version")
                next_version = (version or 0) + 1
                fields["version"] = next_version
                entries = [] if existing.get("_asset_history") else [self.asset_snapshot(existing, 0, "baseline", None)]
                entries.append(self.asset_snapshot({**existing, **fields}, next_version, "edit", datetime.now(timezone.utc).isoformat()))
                result = await self.repo.update_asset_version(record_id, version, fields, entries)
                if not result:
                    raise TestingError(409, "Test asset is no longer active or was changed; reload and retry")
            else:
                record = {"_id": f"TC-{uuid4().hex}", **fields, "status": "Active", "version": 1}
                record["_asset_history"] = [self.asset_snapshot(record, 1, action, datetime.now(timezone.utc).isoformat())]
                result = await self.repo.insert("test_assets", record)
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
            return await self.save_asset(AssetInput(**payload), action="clone")
        if action not in {"approve", "retire"}:
            raise TestingError(400, "Unknown test asset action")
        fields = {"approval": "Approved"} if action == "approve" else {"status": "Retired"}
        version = asset.get("version")
        next_version = (version or 0) + 1
        fields["version"] = next_version
        entries = [] if asset.get("_asset_history") else [self.asset_snapshot(asset, 0, "baseline", None)]
        entries.append(self.asset_snapshot({**asset, **fields}, next_version, action, datetime.now(timezone.utc).isoformat()))
        result = await self.repo.update_asset_version(record_id, version, fields, entries)
        if not result:
            raise TestingError(409, "Test asset is retired or was changed; reload and retry")
        return self.public(result)
