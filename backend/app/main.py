"""Start the demonstration API with one lifespan-managed Mongo client."""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo import AsyncMongoClient
from app.core.config import Settings
from app.core.seed import seed_database
from app.routers.applications import router
from app.routers.testing import router as testing_router
from app.routers.quality import router as quality_router
from app.routers.demand import router as demand_router
from app.routers.platform import router as platform_router


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create an API instance with isolated configuration."""
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        """Open the pooled client, create indexes and seed before serving."""
        client = AsyncMongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)
        try:
            await client.admin.command("ping")
            db = client.get_database(settings.mongodb_db)
            await db["applications"].create_index("name_key", unique=True)
            await db["test_assets"].create_index([("applicationId", 1), ("name_key", 1)], unique=True)
            for collection in ("test_assets", "test_suites", "test_executions", "schedules"):
                await db[collection].create_index("applicationId")
            await db["test_assets"].create_index("suiteId")
            await db["test_executions"].create_index("suiteId")
            await db["releases"].create_index("applicationId")
            await db["demand"].create_index("applicationId")
            await db["capacity_snapshots"].create_index([("month", 1), ("portfolio", 1)])
            if settings.seed_on_startup:
                await seed_database(db)
            app.state.database = db
            yield
        finally:
            await client.close()

    app = FastAPI(title="EQIP demo API", version="1.0.0", description="Fictional inventory; no authentication or enterprise integrations.", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_methods=["*"], allow_headers=["*"])
    app.include_router(router)
    app.include_router(testing_router)
    app.include_router(quality_router)
    app.include_router(demand_router)
    app.include_router(platform_router)

    @app.get("/api/health", tags=["health"])
    async def health() -> dict[str, str]:
        """Report process liveness."""
        return {"status": "ok"}

    return app


app = create_app()
