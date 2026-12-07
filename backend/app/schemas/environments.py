"""Validate fictional environment changes and reservation windows."""
from datetime import datetime, timezone
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class AssociationInput(BaseModel):
    """Identify an application and an optional release belonging to it."""
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    applicationId: str = Field(min_length=1, max_length=100)
    releaseId: str | None = Field(default=None, min_length=1, max_length=100)


class ReservationInput(BaseModel):
    """Capture a half-open reservation window and an unauthenticated actor."""
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    actor: str = Field(min_length=1, max_length=100)
    purpose: str = Field(min_length=3, max_length=200)
    start: datetime
    end: datetime

    @field_validator('start', 'end')
    @classmethod
    def utc_time(cls, value: datetime) -> datetime:
        """Require explicit time zones and normalize to UTC."""
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError('An explicit time zone is required')
        return value.astimezone(timezone.utc)

    @model_validator(mode='after')
    def ordered(self):
        """Reject empty or reversed windows."""
        if self.start >= self.end:
            raise ValueError('End must be after start')
        return self


class ReadinessInput(BaseModel):
    """Capture a manual status assessment, not a live health check."""
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    actor: str = Field(min_length=1, max_length=100)
    availability: Literal['Available', 'Unavailable', 'Maintenance']
    health: Literal['Healthy', 'Degraded', 'Down']
    dataRefreshStatus: Literal['Ready', 'Pending', 'Failed']
    readiness: Literal['Ready', 'Not Ready']
    note: str = Field(min_length=3, max_length=300)

    @model_validator(mode='after')
    def validate_ready(self):
        """Require all sample prerequisites for a ready assessment."""
        if self.readiness == 'Ready' and (self.availability, self.health, self.dataRefreshStatus) != ('Available', 'Healthy', 'Ready'):
            raise ValueError('Ready requires available, healthy, and ready data')
        return self
