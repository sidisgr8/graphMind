"""Shared pytest fixtures using an isolated in-memory/temp SQLite database."""

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["APP_ENV"] = "test"
os.environ["LOG_FORMAT"] = "json"
os.environ["RATE_LIMIT_AUTH_per_min"] = "200"

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from services.api.core.database import get_db
from services.api.core.rate_limit import rate_limiter
from services.api.main import create_app
from services.api.models import Base


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "test_graphmind.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _set_pragma(conn: object, _rec: object) -> None:
        cur = conn.cursor()  # type: ignore[attr-defined]
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    session = testing_session()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    rate_limiter.reset()
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client


def register_user(
    client: TestClient,
    email: str = "researcher@example.edu",
    password: str = "StrongPass!23",
    full_name: str = "Dr. Ada Lovelace",
) -> tuple[dict[str, object], dict[str, str]]:
    res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert res.status_code == 201, res.text
    data = res.json()
    headers = {"X-CSRF-Token": data["csrf_token"]}
    return data, headers
