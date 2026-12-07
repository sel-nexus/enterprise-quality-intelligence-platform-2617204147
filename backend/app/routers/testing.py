"""Expose persisted testing records and simulated schedule operations."""
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.testing import TestingRepository
from app.repositories.in_sprint import InSprintRepository
from app.schemas.testing import AssetImport, AssetInput, ScheduleInput, SuiteInput
from app.services.testing import TestingError, TestingService

router = APIRouter(prefix="/api/v1", tags=["testing"])
Database = Annotated[AsyncDatabase, Depends(get_database)]
COLLECTIONS = {"test-assets": "test_assets", "test-suites": "test_suites", "executions": "test_executions", "schedules": "schedules", "defects": "defects", "unit-results": "unit_results"}
Kind = Literal["test-assets", "test-suites", "executions", "schedules", "defects", "unit-results"]


def service(db: AsyncDatabase) -> TestingService:
    """Construct a service for this request's database."""
    return TestingService(TestingRepository(db))


async def invoke(operation):
    """Translate domain errors into HTTP errors."""
    try:
        return await operation
    except TestingError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.get("/testing/in-sprint")
async def in_sprint(db: Database, portfolio: str | None = Query(None, max_length=80), project: str | None = Query(None, max_length=80), squad: str | None = Query(None, max_length=80), sprint: str | None = Query(None, max_length=80), limit: int = Query(5, ge=1, le=100), offset: int = Query(0, ge=0, le=100000)) -> dict:
    """Return fictional sprint metrics, six PI trends and paginated squad defects."""
    return await InSprintRepository(db).dashboard({'portfolio': portfolio, 'project': project, 'squad': squad, 'sprint': sprint}, limit, offset)


@router.get("/testing/executions/{execution_id}/results")
async def execution_results(execution_id: str, db: Database, limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0, le=100000), status: Literal['PASSED', 'FAILED', 'ERROR'] | None = None, analysis: Literal['Not Started', 'In Progress', 'Root-caused'] | None = None, search: str | None = Query(None, max_length=120)) -> dict:
    """Return a filtered page of fictional per-test results and overall counts."""
    return await invoke(service(db).execution_records(execution_id, 'execution_results', limit, offset, status, analysis, search))


@router.get("/testing/executions/{execution_id}/builds")
async def execution_builds(execution_id: str, db: Database, limit: int = Query(25, ge=1, le=100), offset: int = Query(0, ge=0, le=100000)) -> dict:
    """Return a bounded page of simulated build history."""
    return await invoke(service(db).execution_records(execution_id, 'execution_builds', limit, offset))


@router.get("/testing/test-assets/{record_id}/history")
async def asset_history(record_id: str, db: Database) -> dict:
    """Return the retained versions of an asset."""
    return await invoke(service(db).asset_history(record_id))


@router.get("/testing/{kind}")
async def listing(kind: Kind, db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0), applicationId: str | None = Query(None, max_length=80), suiteId: str | None = Query(None, max_length=80), search: str | None = Query(None, max_length=120), status: str | None = Query(None, max_length=80), segment: str | None = Query(None, max_length=80)) -> dict:
    """List a bounded page of testing records."""
    return await service(db).list(COLLECTIONS[kind], limit, offset, applicationId, suiteId, search, status, segment)


@router.get("/testing/{kind}/{record_id}")
async def detail(kind: Kind, record_id: str, db: Database) -> dict:
    """Return one persisted testing record."""
    return await invoke(service(db).get(COLLECTIONS[kind], record_id))


@router.post("/testing/suites", status_code=201)
async def create_suite(payload: SuiteInput, db: Database) -> dict:
    """Persist a draft suite linked to an existing application."""
    return await invoke(service(db).create_suite(payload))


@router.post("/testing/schedules", status_code=201)
async def create_schedule(payload: ScheduleInput, db: Database) -> dict:
    """Persist a schedule without executing jobs."""
    return await invoke(service(db).save_schedule(payload))


@router.put("/testing/schedules/{record_id}")
async def edit_schedule(record_id: str, payload: ScheduleInput, db: Database) -> dict:
    """Replace the editable fields of a schedule."""
    return await invoke(service(db).save_schedule(payload, record_id))


@router.post("/testing/schedules/{record_id}/{action}")
async def schedule_action(record_id: str, action: Literal["pause", "resume", "disable"], db: Database) -> dict:
    """Change the state of a schedule."""
    return await invoke(service(db).schedule_action(record_id, action))


@router.delete("/testing/schedules/{record_id}", status_code=204)
async def delete_schedule(record_id: str, db: Database) -> Response:
    """Delete an existing schedule."""
    await invoke(service(db).schedule_action(record_id, "delete"))
    return Response(status_code=204)


@router.post("/testing/test-assets", status_code=201)
async def create_asset(payload: AssetInput, db: Database) -> dict:
    """Create a draft asset."""
    return await invoke(service(db).save_asset(payload))


@router.post("/testing/test-assets/import")
async def import_assets(payload: AssetImport, db: Database) -> dict:
    """Import a bounded document without overwriting existing assets."""
    return await invoke(service(db).import_assets(payload.format, payload.content))


@router.put("/testing/test-assets/{record_id}")
async def edit_asset(record_id: str, payload: AssetInput, db: Database) -> dict:
    """Edit an active asset and reset approval."""
    return await invoke(service(db).save_asset(payload, record_id))


@router.post("/testing/test-assets/{record_id}/{action}")
async def asset_action(record_id: str, action: Literal["approve", "clone", "retire"], db: Database) -> dict:
    """Approve, clone, or retire an asset."""
    return await invoke(service(db).asset_action(record_id, action))
