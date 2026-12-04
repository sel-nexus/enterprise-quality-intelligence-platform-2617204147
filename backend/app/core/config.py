"""Load the deployment configuration for the demonstration API."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Describe local defaults, overridable by environment variables."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    mongodb_uri: str = "mongodb://127.0.0.1:27017"
    mongodb_db: str = "eqip"
    seed_on_startup: bool = True
    cors_origins: str = "http://localhost:5173"

    @property
    def origins(self) -> list[str]:
        """Return the explicit browser origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
