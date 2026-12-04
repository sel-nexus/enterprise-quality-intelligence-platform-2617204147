"""Expose fictional release and governance records through the API."""
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.quality import QualityRepository
from app.schemas.quality import DecisionInput, WaiverInput
from app.services.quality import QualityError, QualityService

router = APIRouter(prefix='/api/v1', tags=['release and governance'])
Database = Annotated[AsyncDatabase, Depends(get_database)]
COLLECTIONS = {'releases': 'releases', 'procedures': 'governance_procedures'}
Kind = Literal['releases', 'procedures']


def service(db: AsyncDatabase) -> QualityService:
    """Construct a quality service for the current database."""
    return QualityService(QualityRepository(db))


async def invoke(operation):
    """Map missing records to HTTP not found."""
    try:
        return await operation
    except QualityError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get('/quality/{kind}')
async def listing(kind: Kind, db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    """List a bounded page of release or procedure records."""
    return await service(db).list(COLLECTIONS[kind], limit, offset)


@router.get('/quality/{kind}/{record_id}')
async def detail(kind: Kind, record_id: str, db: Database) -> dict:
    """Read a release or governance procedure."""
    return await invoke(service(db).get(COLLECTIONS[kind], record_id))


@router.post('/quality/releases/{record_id}/review')
async def review(record_id: str, payload: DecisionInput, db: Database) -> dict:
    """Record a demo approval review, not authenticated authorization."""
    return await invoke(service(db).review(record_id, payload))


@router.post('/quality/releases/{record_id}/gates/{gate_id}/waiver')
async def waiver(record_id: str, gate_id: str, payload: WaiverInput, db: Database) -> dict:
    """Record a demo waiver and its rationale."""
    return await invoke(service(db).waive(record_id, gate_id, payload))
