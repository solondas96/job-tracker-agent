import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Protocol

import httpx

from app.matching.places import is_whole_place
from app.matching.roles import match_role
from app.matching.text import html_to_text
from app.matching.workplace import REMOTE_WORD


@dataclass
class RawPosting:
    external_id: str
    url: str
    title: str
    company: str
    description: str  # plain text
    apply_url: str = ""
    locations: list[str] = field(default_factory=list)
    worldwide_claim: bool = False
    workplace: str = "remote"  # what the site says, before the text is read
    employment: str = "unstated"
    posted_at: datetime | None = None
    salary_min: int | None = None
    salary_max: int | None = None
    salary_currency: str | None = None
    salary_period: str | None = None
    salary_text: str = ""


class Feed(Protocol):
    source: str  # "greenhouse"
    name: str  # "greenhouse:gitlab"
    site: str  # shown to people: "GitLab careers"
    from_employer: bool
    found: bool  # True for a company board found automatically, rather than chosen by hand
    complete: bool  # True when one fetch returns every open job, so a missing job has closed

    def fetch(self, client: httpx.Client) -> list[RawPosting]: ...

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        """For feeds that are not complete: which of these jobs are known to be closed."""
        ...


def text_for(title: str, html: str | None) -> str:
    """Turning HTML into text is slow, so it is done only for jobs that will be kept."""
    return html_to_text(html or "") if match_role(title) else ""


def from_timestamp(value: float | int | str | None, *, milliseconds: bool = False) -> datetime | None:
    try:
        number = float(value)  # type: ignore[arg-type]
        return datetime.fromtimestamp(number / (1000 if milliseconds else 1), UTC)
    except (TypeError, ValueError, OSError, OverflowError):
        return None


def from_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace(" ", "T", 1))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def to_int(value) -> int | None:
    try:
        number = int(float(value))
    except (TypeError, ValueError, OverflowError):
        return None
    return number if 0 < number < 2_000_000_000 else None


def remote_segments(location: str) -> list[str]:
    """Drop office cities when remote work is offered beside them.

    "London; Remote" offers an office or remote work, so London does not limit a remote hire. A whole
    country beside "Remote" usually is the limit, so "Remote; United Kingdom" keeps both.
    """
    parts = list(dict.fromkeys(p.strip() for p in re.split(r"[;|•]|\s+or\s+|\s/\s", location) if p.strip()))
    if not any(REMOTE_WORD.search(p) for p in parts):
        return parts
    return [p for p in parts if REMOTE_WORD.search(p) or is_whole_place(p)]
