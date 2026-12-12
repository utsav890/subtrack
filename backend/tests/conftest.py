import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

# Use an isolated SQLite DB for unit/integration tests when TEST_DATABASE_URL is not set
TEST_DB_URL = os.getenv("TEST_DATABASE_URL", "sqlite:///./test_subtrack.db")

from app.core.database import Base, get_db  # noqa: E402
from app.core.rate_limit import auth_rate_limiter  # noqa: E402
from app.main import app  # noqa: E402

connect_args = {"check_same_thread": False} if TEST_DB_URL.startswith("sqlite") else {}
test_engine = create_engine(TEST_DB_URL, connect_args=connect_args)
TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)


@pytest.fixture(autouse=True)
def reset_db() -> Generator[None, None, None]:
    auth_rate_limiter.reset()
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    yield
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
