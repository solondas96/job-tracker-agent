from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.matching.places import is_country

Label = Literal["open", "worldwide", "unclear", "not_open"]
Role = Literal["data_engineer", "data_architect", "data_platform", "ai_data", "analytics_engineer"]
Level = Literal["senior", "lead", "staff", "principal", "architect", "unstated"]
Source = Literal["himalayas", "jobicy", "remotive", "greenhouse", "lever", "ashby"]
TrackerStatus = Literal["saved", "applied", "interviewing", "offer", "rejected"]


class SourceLink(BaseModel):
    source: Source
    url: str
    active: bool


class TrackerOut(BaseModel):
    status: TrackerStatus
    notes: str
    applied_on: date | None
    follow_up_on: date | None
    updated_at: datetime


class TrackerIn(BaseModel):
    status: TrackerStatus
    notes: str = Field(default="", max_length=20_000)
    applied_on: date | None = None
    follow_up_on: date | None = None


class JobOut(BaseModel):
    id: int
    title: str
    company: str
    role: Role
    level: Level
    label: Label
    open_in_future_country: bool
    location_text: str
    evidence: str
    timezone_note: str
    salary_min: int | None
    salary_max: int | None
    salary_currency: str | None
    salary_period: str | None
    salary_text: str
    apply_url: str
    sources: list[SourceLink]
    posted_at: datetime | None
    first_seen_at: datetime
    closed_at: datetime | None
    is_new: bool
    tracker: TrackerOut | None


class JobDetail(JobOut):
    description: str
    allowed_countries: list[str]
    excluded_countries: list[str]


class JobPage(BaseModel):
    items: list[JobOut]
    total: int
    page: int
    page_size: int


class RunOut(BaseModel):
    started_at: datetime
    finished_at: datetime | None
    status: Literal["running", "ok", "partial", "failed"]
    new_jobs: int
    closed_jobs: int


class Summary(BaseModel):
    last_run: RunOut | None
    new_open: int
    new_unclear: int


class FeedHealth(BaseModel):
    source: Source
    feed: str
    status: Literal["ok", "suspicious", "failed"]
    error: str
    last_checked_at: datetime
    last_success_at: datetime | None
    fetched: int
    matched: int


class Health(BaseModel):
    runs: list[RunOut]
    feeds: list[FeedHealth]


class Preferences(BaseModel):
    home_country: str
    future_country: str | None
    timezone: str

    @field_validator("home_country", "future_country")
    @classmethod
    def known_country(cls, value: str | None) -> str | None:
        if value is not None and not is_country(value):
            raise ValueError("Use a two-letter country code, such as IN")
        return value

    @field_validator("timezone")
    @classmethod
    def known_timezone(cls, value: str) -> str:
        from zoneinfo import available_timezones

        if value not in available_timezones():
            raise ValueError("Use a time zone name, such as Asia/Kolkata")
        return value


class Country(BaseModel):
    code: str
    name: str
