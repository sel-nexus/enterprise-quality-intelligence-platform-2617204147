"""Expose bounded simulated platform collections and human review."""
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.platform import PlatformRepository
from app.schemas.platform import ReviewDecision
from app.services.platform import PlatformError, PlatformService

router = APIRouter(prefix='/api/v1/platform', tags=['platform'])
Database = Annotated[AsyncDatabase, Depends(get_database)]


def service(db: AsyncDatabase) -> PlatformService:
    """Bind the shared database to platform operations."""
    return PlatformService(PlatformRepository(db))


async def invoke(operation):
    """Translate platform domain errors into HTTP errors."""
    try:
        return await operation
    except PlatformError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.get('/{kind}')
async def listing(kind: str, db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    """Read a bounded page of fictional records."""
    return await invoke(service(db).list(kind, limit, offset))


@router.get('/{kind}/{record_id}')
async def detail(kind: str, record_id: str, db: Database) -> dict:
    """Read one fictional platform record."""
    return await invoke(service(db).get(kind, record_id))


@router.post('/reviews/{record_id}/decision')
async def decide(record_id: str, payload: ReviewDecision, db: Database) -> dict:
    """Store a mock human decision; this is not authorization."""
    return await invoke(service(db).review(record_id, payload))
