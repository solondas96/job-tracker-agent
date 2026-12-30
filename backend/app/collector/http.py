"""HTTP with polite retries. Every feed goes through here."""

import logging
import threading
import time
from email.utils import parsedate_to_datetime

import httpx

log = logging.getLogger(__name__)

RETRY_STATUSES = {408, 429, 500, 502, 503, 504}
MAX_WAIT = 90.0


# Seconds between two requests to the same site, so that thousands of boards never arrive in a burst.
PAUSE = 0.1
<<<<<<< HEAD
SLOWER = {"apply.workable.com": 0.5, "www.arbeitnow.com": 2}
=======
SLOWER = {"greenhouse.io": 0.2, "workable.com": 0.5, "recruitee.com": 0.5, "arbeitnow.com": 2}
# After "too many requests", three times as long each time.
REFUSED_WAIT = 10.0
>>>>>>> missed-boards
_turns: dict[str, float] = {}
_turns_lock = threading.Lock()


class FeedError(Exception):
    """A feed could not be read, with a message fit to show on the Source health screen."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


<<<<<<< HEAD
def pause(host: str, seconds: float) -> None:
    """A site that says "too many requests" gets a break from every worker, not only from the one it told."""
    with _turns_lock:
        _turns[host] = max(_turns.get(host, 0), time.monotonic() + seconds)


def take_turn(host: str) -> None:
    with _turns_lock:
        now = time.monotonic()
        turn = max(now, _turns.get(host, 0))
        _turns[host] = turn + SLOWER.get(host, PAUSE)
=======
def site_of(url: str) -> str:
    """On Recruitee every company has an address of its own, but they all share one limit."""
    return ".".join(httpx.URL(url).host.split(".")[-2:])


def pause(site: str, seconds: float) -> None:
    """A site that says "too many requests" gets a break from every worker, not only from the one it told."""
    with _turns_lock:
        _turns[site] = max(_turns.get(site, 0), time.monotonic() + seconds)


def take_turn(site: str) -> None:
    with _turns_lock:
        now = time.monotonic()
        turn = max(now, _turns.get(site, 0))
        _turns[site] = turn + SLOWER.get(site, PAUSE)
>>>>>>> missed-boards
    if turn > now:
        time.sleep(turn - now)


def make_client() -> httpx.Client:
    return httpx.Client(
        timeout=httpx.Timeout(30, connect=10),
        follow_redirects=True,
        headers={"User-Agent": "job-tracker-agent/1.0", "Accept": "application/json"},
    )


def _wait(response: httpx.Response | None, attempt: int) -> float:
    header = response.headers.get("Retry-After") if response is not None else None
    if header:
        try:
            return min(float(header), MAX_WAIT)
        except ValueError:
            try:
                return min(max(parsedate_to_datetime(header).timestamp() - time.time(), 0), MAX_WAIT)
            except ValueError:
                pass
    return 2.0 * 3**attempt


def request(client: httpx.Client, url: str, *, attempts: int = 3, **kwargs) -> httpx.Response:
    """GET with retries for temporary failures. Returns any other response, including 404 and 410."""
    problem = ""
    for attempt in range(attempts):
        response = None
<<<<<<< HEAD
        take_turn(httpx.URL(url).host)
=======
        take_turn(site_of(url))
>>>>>>> missed-boards
        try:
            response = client.get(url, **kwargs)
            if response.status_code not in RETRY_STATUSES:
                return response
            problem = f"HTTP {response.status_code}"
        except httpx.TransportError as error:
            problem = type(error).__name__
        if attempt + 1 < attempts:
            wait = _wait(response, attempt)
            if response is not None and response.status_code == 429:
<<<<<<< HEAD
                pause(httpx.URL(url).host, wait)
=======
                wait = max(wait, min(REFUSED_WAIT * 3**attempt, MAX_WAIT))
                pause(site_of(url), wait)
>>>>>>> missed-boards
            log.info("%s from %s, retrying in %.0fs", problem, httpx.URL(url).host, wait)
            time.sleep(wait)
    raise FeedError(f"{problem} after {attempts} attempts", response.status_code if response is not None else None)


def get_json(client: httpx.Client, url: str, **kwargs):
    response = request(client, url, **kwargs)
    if response.status_code != 200:
        raise FeedError(f"HTTP {response.status_code}", response.status_code)
    try:
        return response.json()
    except ValueError as error:
        raise FeedError("The response was not valid JSON") from error
