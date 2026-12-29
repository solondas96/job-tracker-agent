import os

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/jobtracker_test"
)
os.environ.update(APP_PASSWORD="correct horse", SESSION_SECRET="test-secret", COOKIE_SECURE="false")

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.api import auth
from app.db import get_engine, new_session
from app.main import app
from app.models import Base


@pytest.fixture(scope="session", autouse=True)
def schema():
    assert "test" in get_engine().url.database, "Tests erase the database, so its name must contain 'test'"
    with get_engine().begin() as connection:
        connection.execute(text("drop schema public cascade; create schema public"))
    command.upgrade(Config("alembic.ini"), "head")


@pytest.fixture
def db():
    with get_engine().begin() as connection:
        tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
        connection.execute(text(f"truncate {tables} restart identity cascade"))
    with new_session() as session:
        yield session


@pytest.fixture
def anonymous(db):
    auth.failures.clear()
    return TestClient(app, headers={"X-App": "job-tracker"})


@pytest.fixture
def client(anonymous):
    assert anonymous.post("/api/auth/login", json={"password": "correct horse"}).status_code == 200
    return anonymous
