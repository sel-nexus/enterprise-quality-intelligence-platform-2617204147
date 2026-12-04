"""Expose demand intake, decisions and illustrative capacity snapshots."""
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.demand import DemandRepository
from app.schemas.demand import ApprovalInput, IntakeInput, TriageInput
from app.services.demand import DemandError, DemandService

router = APIRouter(prefix='/api/v1/demand', tags=['demand'])
Database = Annotated[AsyncDatabase, Depends(get_database)]


def service(db: AsyncDatabase) -> DemandService:
    """Construct a demand service for the active database."""
    return DemandService(DemandRepository(db))


async def invoke(operation):
    """Translate a missing linked record into an HTTP 404."""
    try:
        return await operation
    except DemandError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get('/capacity')
async def capacity(db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    """Read a bounded page of fictional capacity snapshots."""
    return await service(db).capacity(limit, offset)


@router.get('')
async def listing(db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    """Read a bounded page of demand records."""
    return await service(db).list(limit, offset)


@router.post('', status_code=201)
async def create(payload: IntakeInput, db: Database) -> dict:
    """Persist a new validated intake with a linked application."""
    return await invoke(service(db).create(payload))


@router.get('/{record_id}')
async def detail(record_id: str, db: Database) -> dict:
    """Read a demand record and its audit history."""
    return await invoke(service(db).get(record_id))


@router.post('/{record_id}/triage')
async def triage(record_id: str, payload: TriageInput, db: Database) -> dict:
    """Persist a demonstrative status change."""
    return await invoke(service(db).triage(record_id, payload))


@router.post('/{record_id}/approval')
async def approve(record_id: str, payload: ApprovalInput, db: Database) -> dict:
    """Persist a demonstrative approval, not an authenticated decision."""
    return await invoke(service(db).approve(record_id, payload))
