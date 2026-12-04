"""Expose the application inventory and its overview counts."""
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError
from app.core.database import get_database
from app.repositories.applications import ApplicationRepository
from app.schemas.applications import Application, ApplicationCreate, ApplicationPage, ApplicationPatch, Overview
from app.services.applications import ApplicationService

router = APIRouter(prefix="/api/v1", tags=["applications"])
Database = Annotated[AsyncDatabase, Depends(get_database)]


@router.get("/applications", response_model=ApplicationPage)
async def list_applications(db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    """Return a bounded page of persisted applications."""
    return await ApplicationService(ApplicationRepository(db)).list(limit, offset)


@router.post("/applications", response_model=Application, status_code=201)
async def create_application(payload: ApplicationCreate, db: Database) -> dict:
    """Persist a validated application, rejecting duplicate names."""
    try:
        return await ApplicationService(ApplicationRepository(db)).create(payload)
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=409, detail="An application with this name already exists.") from exc


@router.get("/applications/{app_id}", response_model=Application)
async def get_application(app_id: str, db: Database) -> dict:
    """Return an application or a not-found response."""
    item = await ApplicationService(ApplicationRepository(db)).get(app_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Application not found")
    return item


@router.patch("/applications/{app_id}", response_model=Application)
async def patch_application(app_id: str, payload: ApplicationPatch, db: Database) -> dict:
    """Update a record or report a missing or duplicate application."""
    try:
        item = await ApplicationService(ApplicationRepository(db)).update(app_id, payload)
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=409, detail="An application with this name already exists.") from exc
    if item is None:
        raise HTTPException(status_code=404, detail="Application not found")
    return item


@router.get("/overview", response_model=Overview)
async def overview(db: Database) -> dict:
    """Return actual inventory counts, not enterprise quality metrics."""
    return await ApplicationRepository(db).counts()
