"""Pytest fixtures providing an isolated in-memory/temp SQLite database and TestClient."""

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated test environment before importing app
_tmp_dir = tempfile.mkdtemp(prefix="watercare_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmp_dir, 'test.db').as_posix()}"
os.environ["REPORTS_DIR"] = str(Path(_tmp_dir, "reports"))
os.environ["AUTH_PROVIDER"] = "local"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-pytest-32bytes-minimum"
os.environ["ML_MODEL_PATH"] = ""
os.environ["SEED_DEMO_ON_EMPTY"] = "false"

from app.core.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.database.base import Base  # noqa: E402
from app.database.session import engine  # noqa: E402
from app.main import app  # noqa: E402
from app.ml.model_adapter import model_adapter  # noqa: E402


@pytest.fixture(autouse=True)
def reset_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    model_adapter.reset_cache()
    yield


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c
