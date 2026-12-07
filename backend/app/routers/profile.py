"""Expose unauthenticated demo profile reads and preference writes."""
from typing import Annotated
from fastapi import APIRouter, Depends
from pymongo.asynchronous.database import AsyncDatabase
from app.core.database import get_database
from app.repositories.profile import ProfileRepository
from app.schemas.profile import Preferences, Profile
from app.services.profile import ProfileService

router = APIRouter(prefix='/api/v1/profiles', tags=['demo profiles'])
Database = Annotated[AsyncDatabase, Depends(get_database)]


@router.get('/{persona}', response_model=Profile)
async def get_profile(persona: str, db: Database) -> Profile:
    """Read a fictional persona profile; the key is not an identity credential."""
    return await ProfileService(ProfileRepository(db)).get(persona)


@router.put('/{persona}/preferences', response_model=Profile)
async def save_preferences(persona: str, payload: Preferences, db: Database) -> Profile:
    """Replace the selected demo persona's validated preferences."""
    return await ProfileService(ProfileRepository(db)).save(persona, payload)
