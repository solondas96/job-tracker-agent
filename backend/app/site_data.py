"""The one file the back end hands to the front end, and also its own memory between runs.

Changing a model here changes the contract. `python -m app.site_data ../frontend/contract.json` writes it
out, and the front end makes its types from that.
"""

import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field
from pydantic.json_schema import models_json_schema

Source = Literal[
    "himalayas",
    "jobicy",
    "arbeitnow",
    "platsbanken",
    "greenhouse",
    "lever",
    "ashby",
    "smartrecruiters",
    "workable",
    "recruitee",
]
Role = Literal["data_engineer", "data_architect", "data_platform", "ai_data", "analytics_engineer"]
Level = Literal["junior", "senior", "lead", "staff", "principal", "architect", "manager", "unstated"]
Workplace = Literal["remote", "hybrid", "onsite", "unstated"]
Employment = Literal["full_time", "part_time", "contract", "internship", "unstated"]
Scope = Literal["worldwide", "restricted", "unclear"]
FeedStatus = Literal["ok", "suspicious", "failed"]


class Posting(BaseModel):
    """One listing on one site. `feed` is a site, or a site plus a company board."""

    source: Source
    feed: str
    external_id: str
    url: str


class Job(BaseModel):
    """One real-world opening. Several postings, one per site, can point at it."""

    id: str
    title: str
    company: str
    location_text: str
    apply_url: str
    role: Role
    level: Level
    # The defaults are for files written before these existed, when only remote jobs were kept.
    workplace: Workplace = "remote"
    employment: Employment = "unstated"
    scope: Scope
    allowed_countries: list[str]
    excluded_countries: list[str]
    evidence: str
    timezone_note: str
    skills: list[str]
    salary_min: int | None
    salary_max: int | None
    salary_currency: str | None
    salary_period: str | None
    salary_text: str
    salary_usd_year: int | None
    score: int
    posted_at: datetime | None
    first_seen_at: datetime
    postings: list[Posting]


class Feed(BaseModel):
    source: Source
    feed: str
    found: bool = Field(default=False, description="A company board found automatically")
    status: FeedStatus
    fetched: int
    matched: int
    error: str
    last_success_at: datetime | None
    history: list[tuple[FeedStatus, int]] = Field(description="Status and jobs read in earlier runs, newest first")


class BoardGroup(BaseModel):
    """Company boards found automatically, counted per hiring site. Those without data jobs have no Feed."""

    source: Source
    total: int
    checked: int = Field(
        description="How many were due in the last run. Those without data jobs take turns over a week or two"
    )
    failed: int
    with_jobs: int


class Run(BaseModel):
    started_at: datetime
    finished_at: datetime
    status: Literal["ok", "partial", "failed"]
    new_jobs: int
    closed_jobs: int


class Day(BaseModel):
    """One day in the history behind the charts."""

    date: str
    open: int
    new: int
    closed: int


class Country(BaseModel):
    code: str
    name: str


class SiteData(BaseModel):
    version: Literal[1] = 1
    runs: list[Run] = Field(description="Newest first")
    feeds: list[Feed]
    boards: list[BoardGroup] = []
    history: list[Day] = Field(default=[], description="Oldest first, one for each day with a check")
    waiting: list[str] | None = Field(
        default=None, description="Company boards the last run did not reach, which the next run reads"
    )
    countries: list[Country]
    jobs: list[Job]


def contract() -> dict:
    _, definitions = models_json_schema([(SiteData, "serialization")], ref_template="#/components/schemas/{model}")
    return {
        "openapi": "3.1.0",
        "info": {"title": "Job tracker site data", "version": "1"},
        "paths": {},
        "components": {"schemas": definitions["$defs"]},
    }


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(contract(), indent=2) + "\n")
