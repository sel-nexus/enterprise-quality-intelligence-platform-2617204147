"""Expose bounded fictional adoption and impact reports."""
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.reporting import ReportingRepository
from app.schemas.reporting import ReportingPage, ReportDefinition, ReportPage
from app.services.reporting import REPORTS, ReportingService

router = APIRouter(prefix='/api/v1', tags=['reporting'])
Database = Annotated[AsyncDatabase, Depends(get_database)]
Segment = Literal['Insurance', 'CenterWell', 'Growth', 'Corporate Functions', 'Shared Tech']
APPLICATION_ID_PATTERN = r'^APP-([0-9]+|[0-9a-f]{32})$'


@router.get('/reports/adoption', response_model=ReportingPage)
async def adoption_report(db: Database, applicationId: str | None = Query(None, min_length=1, max_length=64, pattern=APPLICATION_ID_PATTERN),
                          segment: Segment | None = None, limit: int = Query(10, ge=1, le=100),
                          offset: int = Query(0, ge=0, le=2147483647)) -> ReportingPage:
    """List sample snapshots with optional exact-match filters."""
    return await ReportingService(ReportingRepository(db)).list(applicationId, segment, limit, offset)


@router.get('/reports/catalog', response_model=list[ReportDefinition])
async def report_catalog() -> list[ReportDefinition]:
    """List the supported sample report definitions."""
    return [entry[0] for entry in REPORTS.values()]


@router.get('/reports/view/{key}', response_model=ReportPage)
async def report_view(key: str, request: Request, db: Database,
                      segment: Segment | None = None,
                      applicationId: str | None = Query(None, min_length=1, max_length=64, pattern=APPLICATION_ID_PATTERN),
                      automation: Literal['Manual', 'Automated'] | None = None,
                      status: str | None = Query(None, min_length=1, max_length=64, pattern=r'^[A-Za-z]+( [A-Za-z]+)*$'),
                      limit: int = Query(10, ge=1, le=100),
                      offset: int = Query(0, ge=0, le=2147483647)) -> ReportPage:
    """Return an approved, filtered page of stored sample records."""
    if key not in REPORTS:
        raise HTTPException(status_code=404, detail='Report not found')
    supplied = {'segment': segment, 'applicationId': applicationId, 'automation': automation, 'status': status}
    allowed = REPORTS[key][3]
    if any(value is not None and name not in allowed for name, value in supplied.items()):
        raise HTTPException(status_code=422, detail='Filter is not supported by this report')
    if set(request.query_params) - (set(allowed) | {'limit', 'offset'}):
        raise HTTPException(status_code=422, detail='Unknown report parameter')
    return await ReportingService(ReportingRepository(db)).report(key, supplied, limit, offset)
