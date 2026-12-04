"""Validate demonstration release review and waiver requests."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class DecisionInput(BaseModel):
    """Capture a named mock reviewer and a reason for a decision."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reviewer: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=3, max_length=500)
    decision: Literal["Approved", "Changes Requested"]


class WaiverInput(BaseModel):
    """Capture a reason and mock reviewer for a gate waiver."""
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reviewer: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=3, max_length=500)
