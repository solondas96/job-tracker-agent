"""One person, one password. The session is a signed cookie that scripts cannot read."""

import hmac
import time
from collections import deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from itsdangerous import BadSignature, TimestampSigner
from pydantic import BaseModel

from app.config import Settings, get_settings

COOKIE = "session"
WINDOW_SECONDS = 15 * 60
MAX_FAILURES = 10

router = APIRouter(prefix="/api/auth", tags=["auth"])
failures: deque[float] = deque()


class Login(BaseModel):
    password: str


class SessionState(BaseModel):
    signed_in: bool


def signer(settings: Settings) -> TimestampSigner:
    # The password is part of the key, so changing it signs out every device.
    return TimestampSigner(settings.session_secret, salt="session:" + settings.app_password)


def has_session(request: Request, settings: Settings) -> bool:
    if not settings.app_password or not settings.session_secret:
        return False
    try:
        signer(settings).unsign(request.cookies.get(COOKIE, ""), max_age=settings.session_days * 86400)
        return True
    except BadSignature:
        return False


def require_session(request: Request, settings: Settings = Depends(get_settings)) -> None:
    if not has_session(request, settings):
        raise HTTPException(401, "Please sign in")


def require_app_header(request: Request) -> None:
    """Other websites cannot send this header, so they cannot make changes on your behalf."""
    if request.method not in ("GET", "HEAD") and request.headers.get("X-App") != "job-tracker":
        raise HTTPException(403, "Missing X-App header")


@router.get("/session")
def session_state(request: Request, settings: Settings = Depends(get_settings)) -> SessionState:
    return SessionState(signed_in=has_session(request, settings))


@router.post("/login", dependencies=[Depends(require_app_header)])
def login(body: Login, response: Response, settings: Settings = Depends(get_settings)) -> SessionState:
    if not settings.app_password or not settings.session_secret:
        raise HTTPException(503, "Sign-in is not set up yet")
    now = time.monotonic()
    while failures and now - failures[0] > WINDOW_SECONDS:
        failures.popleft()
    if len(failures) >= MAX_FAILURES:
        raise HTTPException(429, "Too many wrong passwords. Try again in 15 minutes.")
    if not hmac.compare_digest(body.password.encode(), settings.app_password.encode()):
        failures.append(now)
        raise HTTPException(401, "That password is not right")
    failures.clear()
    response.set_cookie(
        COOKIE,
        signer(settings).sign(b"owner").decode(),
        max_age=settings.session_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    return SessionState(signed_in=True)


@router.post("/logout", dependencies=[Depends(require_app_header)])
def logout(response: Response) -> SessionState:
    response.delete_cookie(COOKIE, path="/")
    return SessionState(signed_in=False)
