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
Help = Literal["offered", "not_offered", "unstated"]
Mention = Literal["degree", "equity", "paid_leave", "travel", "on_call"]
FeedStatus = Literal["ok", "suspicious", "failed"]


class Posting(BaseModel):
    """One listing on one site. `feed` is a site, or a site plus a company board."""

    source: Source
    feed: str
    external_id: str
    url: str


class Hours(BaseModel):
    """Working hours the posting asks for, when they can be converted to another time zone."""

    zone: str = Field(description="Such as Europe/Berlin")
    start: int | None = Field(description="Minutes after midnight in that zone")
    end: int | None
    overlap: int | None = Field(description="Hours that must overlap")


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
    skills: list[str] = Field(description="Every skill named, wherever it stands")
    must_skills: list[str] = Field(default=[], description="Those in the posting's list of requirements")
    nice_skills: list[str] = Field(default=[], description="Those named only as nice to have")
    years: int | None = Field(default=None, description="Lowest number of years of experience asked for")
    years_evidence: str = ""
    visa: Help = "unstated"
    visa_evidence: str = ""
    relocation: Help = "unstated"
    relocation_evidence: str = ""
    languages: list[str] = Field(default=[], description="Needed besides English")
    mentions: list[Mention] = []
    hours: Hours | None = None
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


class Company(BaseModel):
    """What its postings say about a company with open jobs. The rest of its page is counted from the jobs."""

    id: str = Field(description="Its name without spaces, capitals or endings such as Inc, used in the address")
    names: list[str] = Field(description="Every way the open jobs spell it")
    about: str = Field(default="", description="The first lines of its own introduction")
    size: str = Field(default="", description="The sentence that says how many people work there")
    funding: str = Field(default="", description="The sentence on investors, funding or being listed")
    url: str = Field(default="", description="The posting these sentences come from")
    uk_sponsor: bool = Field(
        default=False, description="It has a job in the UK, and its name is on the register of visa sponsors"
    )
    closed: int = Field(default=0, description="Data jobs taken down in the last 90 days")
    days_open: int | None = Field(default=None, description="How long those stayed up, the middle value")


class SiteData(BaseModel):
    version: Literal[1] = 1
    runs: list[Run] = Field(description="Newest first")
    feeds: list[Feed]
    boards: list[BoardGroup] = []
    history: list[Day] = Field(default=[], description="Oldest first, one for each day with a check")
    rates: dict[str, float] = Field(default={}, description="Units of each currency for one US dollar")
    waiting: list[str] | None = Field(
        default=None, description="Company boards the last run did not reach, which the next run reads"
    )
    countries: list[Country]
    companies: list[Company] = []
    jobs: list[Job]


class Closed(BaseModel):
    """A job that was taken down, kept to recognise it when it is posted again."""

    company: str
    title: str
    countries: list[str]
    first_seen_on: str
    closed_on: str


class NewSkills(BaseModel):
    new: int = Field(description="Jobs that appeared and were posted in the last two weeks")
    skills: dict[str, int]


class SkillDay(BaseModel):
    """Kept per source, so that a source added later does not look like growth."""

    date: str
    sources: dict[Source, NewSkills]


class Signals(BaseModel):
    """The back end's memory for market signals. A file of its own, because the screens do not load it."""

    version: Literal[1] = 1
    days: list[SkillDay] = []
    closed: list[Closed] = []


def contract() -> dict:
    _, definitions = models_json_schema([(SiteData, "serialization")], ref_template="#/components/schemas/{model}")
    return {
        "openapi": "3.1.0",
        "info": {"title": "Upstream site data", "version": "1"},
        "paths": {},
        "components": {"schemas": definitions["$defs"]},
    }


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(contract(), indent=2) + "\n")
