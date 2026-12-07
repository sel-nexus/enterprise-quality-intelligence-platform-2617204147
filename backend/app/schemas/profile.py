"""Validate bounded demonstration profile preferences."""
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Landing = Literal['persona', '/applications', '/hth', '/demand', '/governance', '/reports']


class Preferences(BaseModel):
    """Define stored settings without claiming external delivery or AI execution."""
    model_config = ConfigDict(extra='forbid')
    savedFilters: list[Text] = Field(max_length=20)
    favoriteApplications: list[Text] = Field(max_length=20)
    favoriteSegments: list[Text] = Field(max_length=5)
    notifications: Literal['in-app', 'off']
    dashboard: Literal['standard', 'compact']
    assistant: Literal['show', 'hide']
    landingPage: Landing


class Profile(BaseModel):
    """Expose a fictional persona and its persisted preferences."""
    id: str
    name: str
    email: str
    role: str
    access: str
    focus: str
    segment: str
    preferences: Preferences
