"""Coordinate filtered EQE event log reads."""
from app.repositories.eqe_log import EqeLogRepository
from app.schemas.eqe_log import Category, LogEvent, LogPage, View


class EqeLogService:
    """Expose events with stable paging and independent filters."""

    def __init__(self, repository: EqeLogRepository) -> None:
        """Bind the event repository."""
        self.repository = repository

    async def list(self, view: View, category: Category | None, limit: int, offset: int) -> LogPage:
        """Read a page; All means no view restriction."""
        filters = {}
        if view != 'All':
            filters['view'] = view
        if category is not None:
            filters['category'] = category
        items, total = await self.repository.list(filters, limit, offset)
        return LogPage(items=[LogEvent(id=str(item['_id']), **{k: v for k, v in item.items() if k != '_id'}) for item in items], total=total, limit=limit, offset=offset)
