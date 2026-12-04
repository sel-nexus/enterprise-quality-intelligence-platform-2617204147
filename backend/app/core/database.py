"""Provide access to the lifespan-managed Mongo database."""
from fastapi import Request
from pymongo.asynchronous.database import AsyncDatabase


def get_database(request: Request) -> AsyncDatabase:
    """Return the database belonging to this application instance."""
    return request.app.state.database
