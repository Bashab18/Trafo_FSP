from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/transformer_fsp"
    app_env: str = "development"
    session_cookie: str = "transformer_fsp_session"
    session_ttl_hours: int = 24
    frontend_origins: str = "http://localhost:8000,http://127.0.0.1:8000"
    max_attachment_bytes: int = 4 * 1024 * 1024
    upload_dir: str = "./data/attachments"

    @property
    def origins(self) -> list[str]:
        return [x.strip() for x in self.frontend_origins.split(",") if x.strip()]

@lru_cache
def get_settings() -> Settings:
    return Settings()
