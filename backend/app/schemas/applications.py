"""Validate application inventory requests and responses."""
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Segment = Literal["Insurance", "CenterWell", "Growth", "Corporate Functions", "Shared Tech"]
Lifecycle = Literal["Production", "UAT", "Pre-Prod", "Retiring"]
Criticality = Literal["High", "Medium", "Low"]


class ApplicationCreate(BaseModel):
    """Accept the fields used by the application inventory."""

    model_config = ConfigDict(extra="forbid")
    name: Text
    owner: Text
    segment: Segment
    capability: Text
    technology: Text = "Not recorded"
    lifecycle: Lifecycle = "UAT"
    criticality: Criticality = "Medium"
    score: int = Field(default=0, ge=0, le=100, strict=True)
    environment: Text = "Not mapped"
    release: Text = "Not linked"
    governance: Text = "Not reviewed"
    description: Text = "New simulated application record."


class ApplicationPatch(BaseModel):
    """Accept a nonempty set of validated application changes."""

    model_config = ConfigDict(extra="forbid")
    name: Text | None = None
    owner: Text | None = None
    segment: Segment | None = None
    capability: Text | None = None
    technology: Text | None = None
    lifecycle: Lifecycle | None = None
    criticality: Criticality | None = None
    score: int | None = Field(default=None, ge=0, le=100, strict=True)
    environment: Text | None = None
    release: Text | None = None
    governance: Text | None = None
    description: Text | None = None

    @model_validator(mode="after")
    def require_changes(self):
        """Reject empty updates and explicit nulls."""
        if not self.model_fields_set or any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("Provide at least one non-null field")
        return self


class Application(ApplicationCreate):
    """Expose a persisted application without internal fields."""

    id: str
    updated: str


class ApplicationPage(BaseModel):
    """Describe a bounded inventory page."""

    items: list[Application]
    total: int
    limit: int
    offset: int


class MasterRecord(BaseModel):
    """Expose a fictional catalog record and its current application references."""

    id: str
    kind: Literal['apis', 'dependencies', 'ownership']
    applicationId: str
    application: str
    segment: Segment
    name: str
    description: str
    category: str
    targetApplicationId: str | None = None
    targetApplication: str | None = None
    email: str | None = None


class MasterPage(BaseModel):
    """Describe a bounded, filtered catalog page."""

    items: list[MasterRecord]
    total: int
    limit: int
    offset: int


class Overview(BaseModel):
    """Expose counts calculated from stored applications."""

    total_applications: int
    high_criticality: int
    in_production: int
    below_quality_70: int
