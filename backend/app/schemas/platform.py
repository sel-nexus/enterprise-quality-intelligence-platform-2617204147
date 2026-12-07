"""Validate demonstration review decisions."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, ValidationInfo


class ReviewDecision(BaseModel):
    """Capture an attributed mock decision and its rationale."""
    model_config = ConfigDict(extra='forbid')
    decision: Literal['Approved', 'Rejected', 'Escalated']
    actor: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=3, max_length=500)

    @field_validator('actor', 'reason')
    @classmethod
    def trim_text(cls, value: str, info: ValidationInfo) -> str:
        """Reject whitespace-only and too-short values after trimming."""
        value = value.strip()
        if len(value) < (3 if info.field_name == 'reason' else 1):
            raise ValueError('Text is too short')
        return value


class UserUpdate(BaseModel):
    """Accept a simulated status and role backed by a demo profile."""
    model_config = ConfigDict(extra='forbid')
    status: Literal['Active', 'Inactive']
    role: str = Field(min_length=1, max_length=100)


class SettingUpdate(BaseModel):
    """Accept bounded demo settings and a self-declared audit actor."""
    model_config = ConfigDict(extra='forbid')
    value: str = Field(min_length=1, max_length=500)
    enabled: bool = Field(strict=True)
    actor: str = Field(min_length=1, max_length=100)

    @field_validator('value', 'actor')
    @classmethod
    def trim_setting(cls, value: str) -> str:
        """Reject blank text after removing surrounding whitespace."""
        value = value.strip()
        if not value:
            raise ValueError('Text cannot be blank')
        return value
