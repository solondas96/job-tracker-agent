"""Make a data file through the real collector, for the browser tests: `python -m tests.seed OUT`."""

import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.collector.http import FeedError
from app.collector.run import collect
from app.collector.sources.base import RawPosting


class SeedFeed:
    def __init__(self, name, site, postings=(), error=None, found=False):
        self.name, self.site, self.source = name, site, name.split(":")[0]
        self.from_employer = self.complete = ":" in name
        self.found = found
        self.postings, self.error = list(postings), error

    def fetch(self, client):
        if self.error:
            raise self.error
        return self.postings

    def find_closed(self, client, external_ids):
        return set()


NAMES = """Adatum,Alpine Loop,Birchwell,Bluefin Labs,Brightlane,Cedarworks,Cobalt Yard,Coho,Copperline,Driftwood AI,Elm & Oak,
Fourth Coffee,Glasshouse,Graphite Bay,Harbourline,Ironbark,Juniper Row,Kestrel Data,Lamna,Litware,Marigold,Nod,Orchard Nine,
Proseware,Quillstone,Relecloud,Saltmarsh,Trey,VanArsdel,Wingtip""".replace("\n", "").split(",")


def job(id, title, company, locations=(), description="Build and run data pipelines.", days=0, **extra):
    url = f"https://example.com/jobs/{id}"
    posted = datetime.now(UTC) - timedelta(days=days)
    return RawPosting(id, url, title, company, description, url, list(locations), posted_at=posted, **extra)


def main() -> None:
    northwind = [
        job(
            "n1",
            "Senior Data Engineer",
            "Northwind",
            ["Remote - India"],
            "About Northwind\nNorthwind moves fresh food from 4,000 farms to shops in 12 countries. We have more than 1,500 employees.\nThe role\n"
            "Design Snowflake and dbt pipelines.\n\nYou need four hours of overlap with CET working hours.\n"
            "Requirements\n5+ years of experience in data engineering\nStrong Python, SQL and Airflow\n"
            "Nice to have\nKafka and Terraform\nBenefits\nStock options and 25 days of paid leave\n"
            "We do not provide visa sponsorship for this role.\nWe offer relocation assistance within India.",
            salary_min=70000,
            salary_max=95000,
            salary_currency="USD",
            salary_period="annual",
        ),
        job("n2", "Lead Data Engineer", "Northwind", ["Remote - United States"], days=2),
        job(
            "n3",
            "Senior Data Platform Engineer",
            "Northwind",
            ["Pune, India"],
            days=2,
            workplace="hybrid",
            employment="full_time",
        ),
        job("n4", "Lead Data Architect", "Northwind", ["Dubai"], days=3, workplace="onsite", employment="contract"),
        job("n5", "Junior Data Engineer", "Northwind", ["Bengaluru, India"], days=1, workplace="unstated"),
    ]
    himalayas = [
        job("h1", "Sr. Data Engineer (Remote)", "Northwind", ["India"]),
        job("h2", "Senior Data Architect", "Contoso", ["India", "United Arab Emirates"], days=1),
        job("h3", "Lead Data & AI Engineer", "Fabrikam", worldwide_claim=True, days=3),
        job("h4", "Staff Data Platform Engineer", "Tailspin", ["Remote"], days=1),
        *(job(f"m{i}", "Senior Data Engineer", NAMES[i], ["India"], days=5 + i) for i in range(30)),
    ]
    feeds = [
        SeedFeed("greenhouse:northwind", "Northwind careers", northwind),
        SeedFeed("himalayas", "Himalayas", himalayas),
        SeedFeed("lever:brokenco", "BrokenCo careers", error=FeedError("The site answered 503 after 4 tries")),
        SeedFeed(
            "workable:fabrikam",
            "Fabrikam careers",
            [job("w1", "Lead Data & AI Engineer", "Fabrikam", ["Remote"])],
            found=True,
        ),
        *(SeedFeed(f"workable:quiet{i}", "", found=True) for i in range(40)),
    ]
    out = Path(sys.argv[1])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(collect(None, feeds, None).model_dump_json())


if __name__ == "__main__":
    main()
