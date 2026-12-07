"""Describe the public fictional event log contract."""
from typing import Literal
from pydantic import BaseModel

View = Literal['All', 'Deployments', 'Executions', 'Environments', 'Alerts', 'Governance']
Category = Literal['Automation', 'Test Data', 'Execution', 'Service Virtualization', 'Governance']


class LogEvent(BaseModel):
    """Expose an event and its local record references."""
    id: str
    view: Literal['Deployments', 'Executions', 'Environments', 'Alerts', 'Governance']
    category: Category
    timestamp: str
    summary: str
    applicationId: str
    application: str
    segment: str
    environment: str
    status: str
    executionId: str | None = None
    releaseId: str | None = None
    procedureId: str | None = None


class LogPage(BaseModel):
    """Return a bounded page and the number matching its filters."""
    items: list[LogEvent]
    total: int
    limit: int
    offset: int
