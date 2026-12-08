from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Whimsy-Box 全域热点与趋势分析平台"
    app_env: str = "development"
    app_host: str = "127.0.0.1"
    app_port: int = 8000

    database_path: str = "data/whimsy_box.db"

    scheduler_enabled: bool = True
    collect_interval_minutes: int = 20
    http_timeout_seconds: float = 15.0

    dailyhot_api_base: str = ""
    tikhub_api_key: str = ""
    tikhub_api_base: str = "https://api.tikhub.io"
    apify_token: str = ""
    apify_douyin_video_actor: str = ""
    apify_douyin_music_actor: str = ""
    apify_prefer_last_run: bool = True
    tavily_api_key: str = ""
    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    llm_reasoning_model: str = ""
    open_api_key: str = ""
    creator_persona: str = "关注科技、商业财经与社会趋势的理性深度观察者，擅长用通俗案例讲透底层逻辑"
    cors_origins: str = "*"
    creator_niche_keywords: str = "AI,人工智能,大模型,科技,财经,消费,新能源,政策,职场,创业,商业,副业,自媒体,微信"

    @property
    def niche_keyword_list(self) -> list[str]:
        return [kw.strip().lower() for kw in self.creator_niche_keywords.split(",") if kw.strip()]

    @property
    def resolved_db_path(self) -> Path:
        path = Path(self.database_path)
        if not path.is_absolute():
            path = BACKEND_ROOT / path
        return path

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
