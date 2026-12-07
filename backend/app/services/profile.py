"""Apply validation and presentation rules for demo profiles."""
from fastapi import HTTPException
from app.repositories.profile import ProfileRepository
from app.schemas.profile import Preferences, Profile

SEGMENTS = {'Insurance', 'CenterWell', 'Growth', 'Corporate Functions', 'Shared Tech'}


class ProfileService:
    """Manage profiles without authentication or authorization claims."""
    def __init__(self, repository: ProfileRepository) -> None:
        """Bind the profile repository."""
        self.repository = repository

    @staticmethod
    def present(record: dict | None) -> Profile:
        """Map a stored record to its public response or report absence."""
        if record is None:
            raise HTTPException(status_code=404, detail='Demo persona not found.')
        return Profile.model_validate({**record, 'id': record['_id']})

    async def get(self, persona: str) -> Profile:
        """Return one seeded persona's profile."""
        return self.present(await self.repository.get(persona))

    async def save(self, persona: str, preferences: Preferences) -> Profile:
        """Validate favorites and save the complete preference set."""
        if await self.repository.get(persona) is None:
            raise HTTPException(status_code=404, detail='Demo persona not found.')
        for values in (preferences.savedFilters, preferences.favoriteApplications, preferences.favoriteSegments):
            if len(values) != len(set(values)):
                raise HTTPException(status_code=422, detail='Duplicate preferences are not allowed.')
        if not set(preferences.favoriteSegments).issubset(SEGMENTS):
            raise HTTPException(status_code=422, detail='Unknown favorite segment.')
        if not await self.repository.applications_exist(preferences.favoriteApplications):
            raise HTTPException(status_code=422, detail='Unknown favorite application.')
        return self.present(await self.repository.save(persona, preferences.model_dump()))
