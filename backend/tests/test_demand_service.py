"""Exercise demand service branches with real isolated MongoDB."""
import os
from uuid import uuid4
import pytest
import pytest_asyncio
from pymongo import AsyncMongoClient
from app.core.seed import seed_database
from app.repositories.demand import DemandRepository
from app.schemas.demand import ApprovalInput, IntakeInput, TriageInput
from app.services.demand import DemandError, DemandService


@pytest_asyncio.fixture
async def service():
    """Provide seeded service data and clean it up afterward."""
    client = AsyncMongoClient(os.getenv('TEST_MONGODB_URI', 'mongodb://127.0.0.1:27017'), serverSelectionTimeoutMS=5000)
    name = f'eqip_demand_service_{uuid4().hex}'
    try:
        db = client[name]
        await seed_database(db)
        yield DemandService(DemandRepository(db)), db
    finally:
        await client.drop_database(name)
        await client.close()


@pytest.mark.asyncio
async def test_pages_and_missing_record(service):
    svc, _ = service
    assert (await svc.list(2, 1))['items'][0]['id'] == 'DEM-102'
    assert (await svc.list(2, 5))['items'] == []
    assert (await svc.capacity(100, 0))['total'] == 60
    assert (await svc.capacity(2, 60))['items'] == []
    assert (await svc.get('DEM-101'))['riskReason'] == 'Capacity shortage'
    with pytest.raises(DemandError, match='Demand not found'):
        await svc.get('missing')


@pytest.mark.asyncio
async def test_decision_branches_and_audit(service):
    svc, db = service
    triage = TriageInput(status='Queued', actor='Dana', reason='Review requested')
    updated = await svc.triage('DEM-102', triage)
    assert updated['status'] == 'Queued'
    approved = await svc.approve('DEM-102', ApprovalInput(decision='Approved', actor='Lee', reason='Reviewed', committedFte=2))
    assert approved['status'] == 'Approved' and approved['committedFte'] == 2
    rejected = await svc.approve('DEM-102', ApprovalInput(decision='Rejected', actor='Lee', reason='Reconsidered', committedFte=0))
    assert rejected['status'] == 'In Review' and rejected['committedFte'] == 0
    assert len((await db.demand.find_one({'_id': 'DEM-102'}))['history']) == 4
    with pytest.raises(DemandError):
        await svc.triage('missing', triage)
    with pytest.raises(DemandError):
        await svc.approve('missing', ApprovalInput(decision='Pending', actor='Lee', reason='Reviewed', committedFte=0))


@pytest.mark.asyncio
async def test_create_validates_application_reference(service):
    svc, db = service
    data = {'initiative': 'New intake', 'requestType': 'Integration Request', 'requestor': 'Dana', 'segment': 'Insurance', 'portfolio': 'Insurance', 'applicationId': 'APP-101', 'priority': 'Low', 'risk': 'Low', 'requestedDate': '2026-01-01', 'goLiveDate': '2026-01-01', 'estimatedFte': 0}
    created = await svc.create(IntakeInput(**data))
    assert (await db.demand.find_one({'_id': created['id']}))['application'] == 'Claims Hub'
    with pytest.raises(DemandError, match='Application not found'):
        await svc.create(IntakeInput(**{**data, 'applicationId': 'missing'}))
    assert await db.demand.count_documents({}) == 6
