from __future__ import annotations

from sqlalchemy import Engine, create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import Settings


class Base(DeclarativeBase):
    pass


def ensure_schema_columns(engine: Engine) -> None:
    """Apply lightweight additive column migrations for existing databases."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    if "videos" in tables:
        video_cols = {col["name"] for col in inspector.get_columns("videos")}
        uuid_sql_type = "UUID" if engine.dialect.name == "postgresql" else "CHAR(32)"
        with engine.begin() as conn:
            if "group_id" not in video_cols:
                conn.execute(text(f"ALTER TABLE videos ADD COLUMN group_id {uuid_sql_type}"))
            if "group_name" not in video_cols:
                conn.execute(text("ALTER TABLE videos ADD COLUMN group_name VARCHAR(255)"))
            if "part_number" not in video_cols:
                conn.execute(text("ALTER TABLE videos ADD COLUMN part_number INTEGER"))
            if "total_parts" not in video_cols:
                conn.execute(text("ALTER TABLE videos ADD COLUMN total_parts INTEGER"))

    if "annotations" in tables:
        existing_cols = {col["name"] for col in inspector.get_columns("annotations")}
        with engine.begin() as conn:
            if "end_timestamp_seconds" not in existing_cols:
                conn.execute(text("ALTER TABLE annotations ADD COLUMN end_timestamp_seconds FLOAT"))
            if "bbox" not in existing_cols:
                conn.execute(text("ALTER TABLE annotations ADD COLUMN bbox JSON"))
            if "bboxes" not in existing_cols:
                conn.execute(text("ALTER TABLE annotations ADD COLUMN bboxes JSON"))


def normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def build_engine(settings: Settings) -> Engine:
    url = normalize_database_url(settings.database_url)
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(url, pool_pre_ping=True, connect_args=connect_args)


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
