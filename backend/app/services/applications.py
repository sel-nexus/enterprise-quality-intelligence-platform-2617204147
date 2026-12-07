"""Apply inventory rules between the API and MongoDB."""
from datetime import datetime, timezone
from uuid import uuid4
from typing import Any
from app.repositories.applications import ApplicationRepository
from app.schemas.applications import ApplicationCreate, ApplicationPatch


def present(document: dict[str, Any]) -> dict[str, Any]:
    """Translate the stored key to the public identifier."""
    return {"id": document["_id"], **{key: value for key, value in document.items() if key not in ("_id", "name_key")}}


class ApplicationService:
    """Coordinate application persistence and normalized uniqueness."""

    def __init__(self, repository: ApplicationRepository) -> None:
        """Use the supplied Mongo repository."""
        self.repository = repository

    async def list(self, limit: int, offset: int) -> dict[str, Any]:
        """Return a page of public records."""
        items, total = await self.repository.list(limit, offset)
        return {"items": [present(item) for item in items], "total": total, "limit": limit, "offset": offset}

    async def get(self, app_id: str) -> dict[str, Any] | None:
        """Return a public record if it exists."""
        document = await self.repository.get(app_id)
        return present(document) if document else None

    async def list_master(self, kind: str, limit: int, offset: int, app_id: str | None,
                          segment: str | None, search: str | None) -> dict[str, Any] | None:
        """Return filtered catalog records or signal a missing selected application."""
        if app_id and not await self.repository.get(app_id):
            return None
        items, total = await self.repository.list_master(kind, limit, offset, app_id, segment, search)
        return {"items": [present(item) for item in items], "total": total, "limit": limit, "offset": offset}

    async def create(self, payload: ApplicationCreate) -> dict[str, Any]:
        """Create an independently identified inventory record."""
        fields = payload.model_dump()
        fields.update(_id=f"APP-{uuid4().hex}", name_key=payload.name.casefold(), updated=datetime.now(timezone.utc).date().isoformat())
        return present(await self.repository.create(fields))

    async def update(self, app_id: str, payload: ApplicationPatch) -> dict[str, Any] | None:
        """Update only supplied fields and return the stored record."""
        fields = payload.model_dump(exclude_unset=True)
        if "name" in fields:
            fields["name_key"] = fields["name"].casefold()
        fields["updated"] = datetime.now(timezone.utc).date().isoformat()
        document = await self.repository.update(app_id, fields)
        return present(document) if document else None
