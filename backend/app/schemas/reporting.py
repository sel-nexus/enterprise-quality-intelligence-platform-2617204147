"""Define fictional adoption snapshot responses."""
from typing import Any
from pydantic import BaseModel


class Measure(BaseModel):
    """Describe a sample measure without implying a calculated result."""
    label: str
    value: str


class AdoptionSnapshot(BaseModel):
    """Expose a linked application snapshot and its illustrative measures."""
    id: str
    applicationId: str
    application: str
    segment: str
    period: str
    source: str
    measures: list[Measure]


class ReportingPage(BaseModel):
    """Return a bounded page of snapshots and the matching count."""
    items: list[AdoptionSnapshot]
    total: int
    limit: int
    offset: int


class ReportColumn(BaseModel):
    """Describe an available report field."""
    key: str
    label: str


class ReportDefinition(BaseModel):
    """Describe a report and its exact-match filters."""
    key: str
    name: str
    description: str
    columns: list[ReportColumn]
    filters: list[ReportColumn]


class ReportPage(BaseModel):
    """Return a bounded page and matching count."""
    report: ReportDefinition
    items: list[dict[str, Any]]
    total: int
    limit: int
    offset: int
