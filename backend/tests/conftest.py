"""Pytest fixtures providing isolated temporary SQLite databases and TestClient."""
from pathlib import Path
import sys
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import Base, create_db_engine, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services.seed import seed_database  # noqa: E402


@pytest.fixture()
def test_db_session(tmp_path):
    db_file = tmp_path / "test_poshann.db"
    eng = create_db_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(bind=eng)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=eng, future=True)
    db = TestingSessionLocal()
    seed_database(db)
    try:
        yield db, TestingSessionLocal, eng
    finally:
        db.close()
        eng.dispose()


@pytest.fixture()
def client(test_db_session):
    db, TestingSessionLocal, _ = test_db_session

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
