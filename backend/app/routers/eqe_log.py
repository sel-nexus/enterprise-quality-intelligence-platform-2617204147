"""Expose the fictional EQE event log."""
from typing import Annotated
from fastapi import APIRouter, Depends, Query
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.eqe_log import EqeLogRepository
from app.schemas.eqe_log import Category, LogPage, View
from app.services.eqe_log import EqeLogService

router = APIRouter(prefix='/api/v1', tags=['EQE log'])
Database = Annotated[AsyncDatabase, Depends(get_database)]


@router.get('/eqe-log', response_model=LogPage)
async def list_events(db: Database, view: View = 'All', category: Category | None = None,
                      limit: int = Query(10, ge=1, le=100), offset: int = Query(0, ge=0, le=2147483647)) -> LogPage:
    """List a filtered page of fictional event records."""
    return await EqeLogService(EqeLogRepository(db)).list(view, category, limit, offset)
