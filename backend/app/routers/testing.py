"""Expose persisted testing records and simulated schedule operations."""
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.testing import TestingRepository
from app.schemas.testing import AssetInput, ScheduleInput
from app.services.testing import TestingError, TestingService

router = APIRouter(prefix="/api/v1", tags=["testing"])
Database = Annotated[AsyncDatabase, Depends(get_database)]
COLLECTIONS = {"test-assets": "test_assets", "test-suites": "test_suites", "executions": "test_executions", "schedules": "schedules"}
Kind = Literal["test-assets", "test-suites", "executions", "schedules"]


def service(db: AsyncDatabase) -> TestingService:
    """Construct a service for this request's database."""
    return TestingService(TestingRepository(db))


async def invoke(operation):
    """Translate domain errors into HTTP errors."""
    try:
        return await operation
    except TestingError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.get("/testing/{kind}")
async def listing(kind: Kind, db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0), applicationId: str | None = Query(None, max_length=80), suiteId: str | None = Query(None, max_length=80)) -> dict:
    """List a bounded page of testing records."""
    return await service(db).list(COLLECTIONS[kind], limit, offset, applicationId, suiteId)


@router.get("/testing/{kind}/{record_id}")
async def detail(kind: Kind, record_id: str, db: Database) -> dict:
    """Return one persisted testing record."""
    return await invoke(service(db).get(COLLECTIONS[kind], record_id))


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


@router.put("/testing/test-assets/{record_id}")
async def edit_asset(record_id: str, payload: AssetInput, db: Database) -> dict:
    """Edit an active asset and reset approval."""
    return await invoke(service(db).save_asset(payload, record_id))


@router.post("/testing/test-assets/{record_id}/{action}")
async def asset_action(record_id: str, action: Literal["approve", "clone", "retire"], db: Database) -> dict:
    """Approve, clone, or retire an asset."""
    return await invoke(service(db).asset_action(record_id, action))
