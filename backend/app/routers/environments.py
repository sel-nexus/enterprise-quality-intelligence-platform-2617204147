"""Expose bounded environment inventory and demo actions."""
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.environments import EnvironmentRepository
from app.schemas.environments import AssociationInput, ReadinessInput, ReservationInput
from app.services.environments import EnvironmentError, EnvironmentService

router = APIRouter(prefix='/api/v1/environments', tags=['environments'])
Database = Annotated[AsyncDatabase, Depends(get_database)]


def service(db: AsyncDatabase) -> EnvironmentService:
    """Construct the service from the lifespan-managed database."""
    return EnvironmentService(EnvironmentRepository(db))


async def invoke(operation):
    """Map expected service errors to HTTP responses."""
    try:
        return await operation
    except EnvironmentError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc


@router.get('')
async def listing(db: Database, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0, le=2147483647),
                  applicationId: str | None = Query(None, min_length=1, max_length=100), releaseId: str | None = Query(None, min_length=1, max_length=100), segment: str | None = Query(None, max_length=100),
                  availability: Literal['Available', 'Unavailable', 'Maintenance'] | None = None,
                  readiness: Literal['Ready', 'Not Ready'] | None = None) -> dict:
    """Read a filtered page of environments."""
    return await service(db).list({'applicationId': applicationId, 'releaseId': releaseId, 'segment': segment, 'availability': availability, 'readiness': readiness}, limit, offset)


@router.get('/{record_id}')
async def detail(record_id: str, db: Database) -> dict:
    """Read one environment and its recorded history."""
    return await invoke(service(db).get(record_id))


@router.put('/{record_id}/association')
async def association(record_id: str, payload: AssociationInput, db: Database) -> dict:
    """Associate an existing application and optional matching release."""
    return await invoke(service(db).associate(record_id, payload))


@router.post('/{record_id}/reservations', status_code=201)
async def reserve(record_id: str, payload: ReservationInput, db: Database) -> dict:
    """Reserve a non-overlapping interval using a self-declared identity."""
    return await invoke(service(db).reserve(record_id, payload))


@router.post('/{record_id}/readiness')
async def readiness(record_id: str, payload: ReadinessInput, db: Database) -> dict:
    """Store a validated manual readiness assessment."""
    return await invoke(service(db).assess(record_id, payload))
