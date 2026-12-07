"""Validate testing and schedule requests at the API boundary."""
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Fields(BaseModel):
    """Reject unrecognized fields and trim submitted text."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class SuiteInput(Fields):
    """Describe a new suite and its testing requirements."""
    name: str = Field(min_length=1, max_length=120)
    applicationId: str = Field(min_length=1, max_length=80)
    owner: str = Field(min_length=1, max_length=100)
    frequency: Literal["Daily", "Weekly", "Monthly"]
    environment: str = Field(min_length=1, max_length=80)
    data: str = Field(min_length=1, max_length=120)
    releaseId: str | None = Field(default=None, min_length=1, max_length=80)
    # Preserve only the old explicit unlinked sentinel; names are not identifiers.
    release: Literal["Not linked"] | None = None


class ScheduleInput(Fields):
    """Describe the editable fields of a simulated schedule."""
    name: str = Field(min_length=1, max_length=120)
    applicationId: str = Field(min_length=1, max_length=80)
    suiteId: str = Field(min_length=1, max_length=80)
    environment: str = Field(min_length=1, max_length=80)
    frequency: Literal["Daily", "Weekly", "Monthly"]
    time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    timezone: str = Field(min_length=1, max_length=100)
    owner: str = Field(default="Demo user", min_length=1, max_length=100)

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, value: str) -> str:
        """Reject time zones not known to the runtime."""
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("Choose a valid time zone") from exc
        return value


class AssetInput(Fields):
    """Describe editable test-asset fields."""
    name: str = Field(min_length=1, max_length=120)
    applicationId: str = Field(min_length=1, max_length=80)
    suiteId: str = Field(min_length=1, max_length=80)
    type: str = Field(min_length=1, max_length=80)
    automation: Literal["Automated", "Manual", "Not Required", "Not Feasible"]
    owner: str = Field(min_length=1, max_length=100)
    priority: Literal["High", "Medium", "Low"]
    requirement: str = Field(min_length=1, max_length=120)


class AssetImport(Fields):
    """Accept a bounded JSON or CSV document containing asset inputs."""
    format: Literal["json", "csv"]
    content: str = Field(min_length=1, max_length=1000000)
