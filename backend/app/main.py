import json
import sys
from pathlib import Path

from fastapi import FastAPI, HTTPException
from sqlalchemy import text

from app.api import auth, routes
from app.config import get_settings
from app.db import get_engine

app = FastAPI(title="Job tracker", version="1.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
app.include_router(auth.router)
app.include_router(routes.router)


@app.get("/api/health", tags=["status"])
def health() -> dict[str, str]:
    settings = get_settings()
    if not settings.app_password or not settings.session_secret:
        raise HTTPException(503, "APP_PASSWORD and SESSION_SECRET must both be set")
    try:
        with get_engine().connect() as connection:
            connection.execute(text("select 1 from jobs limit 1"))
    except Exception as error:
        raise HTTPException(503, "The database is not ready") from error
    return {"status": "ok"}


@app.middleware("http")
async def no_store(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    return response


if __name__ == "__main__":  # python -m app.main openapi.json
    Path(sys.argv[1]).write_text(json.dumps(app.openapi(), indent=2) + "\n")
