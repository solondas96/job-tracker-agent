import time

import pytest

from app.matching.facts import Hours, Pay, heading_of, read_facts, read_hours, read_pay, split_skills, years_needed

POSTING = """About us
We are a Series B company that uses Python.
What you'll do
Build streaming pipelines on Kafka.
Requirements
5+ years of experience in data engineering
Strong SQL and Python
Experience with Airflow or Dagster; Databricks is a plus
Nice to have
Snowflake
Python for machine learning
2 years of experience with Terraform
Benefits
Stock options and 25 days of paid leave
"""


def test_skills_are_split_by_heading_and_wording():
    must, nice = split_skills(POSTING)
    assert must == ["Python", "SQL", "Airflow", "Dagster"]
    assert nice == ["Databricks", "Snowflake", "Terraform"]


def test_a_whole_posting():
    facts = read_facts(POSTING)
    assert (facts.years, facts.years_evidence) == (5, "5+ years of experience in data engineering")
    assert facts.mentions == ["equity", "paid_leave"]
    assert (facts.visa, facts.relocation, facts.languages) == ("unstated", "unstated", [])


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Our Seniors typically have at least 6 years’ commercial experience.", 6),
        ("• 10-15+ years of professional experience in data platform engineering", 10),
        ("Five or more years of experience with SQL.", 5),
        ("Eight (8) years of experience as a data engineer", 8),
        ("3+ years with Spark experience\n8+ years of software engineering experience", 8),
        ("5+ years of experience with a master's, or 8 years with a bachelor's.", 5),
        ("Must be 18 years of age or older", None),
        ("For over 20 years our company has built experience in data.", None),
        ("Since 2006, we have grown for 10 years.", None),
        ("Nice to have\n10+ years of experience", None),
        ("We have 30 years of experience.", None),
        ("Mehr als 4 Jahre Erfahrung mit SQL", 4),
    ],
)
def test_years(text, expected):
    assert years_needed(text)[0] == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("We do not sponsor H1B visas", "not_offered"),
        ("Please note that we do not provide visa sponsorship or relocation support for this role.", "not_offered"),
        ("Visa sponsorship is not available.", "not_offered"),
        (
            "Must have work authorization that does not now or in the future require sponsorship of a visa.",
            "not_offered",
        ),
        ("Unrestricted authorization to work in the US without the need for employer sponsorship.", "not_offered"),
        ("We are unable to provide sponsorship at this time.", "not_offered"),
        ("Visa sponsorship: No", "not_offered"),
        ("Visa sponsorship is available.", "offered"),
        ("Visa sponsorship", "offered"),
        ("We can sponsor visas for this role.", "offered"),
        ("We help with your work permit and move.", "offered"),
        ("Not only do we offer visa sponsorship, we also pay your flight.", "offered"),
        ("You will build pipelines for Visa and Mastercard.", "unstated"),
        ("Employer-sponsored health insurance is available.", "unstated"),
        ("Work with executive sponsors to support delivery.", "unstated"),
        ("Will you require visa sponsorship?", "unstated"),
    ],
)
def test_visa(text, expected):
    facts = read_facts(text)
    assert facts.visa == expected
    assert bool(facts.visa_evidence) == (expected != "unstated")


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("We offer relocation assistance to new employees.", "offered"),
        ("Relocation Assistance Provided: No", "not_offered"),
        ("Unfortunately, we are unable to support relocation", "not_offered"),
        ("Relocation package", "offered"),
        ("Must be willing to relocate to Austin.", "unstated"),
        ("Build pipelines.", "unstated"),
    ],
)
def test_relocation(text, expected):
    assert read_facts(text).relocation == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Availability to overlap with 09:00–17:00 Paris time.", Hours("Europe/Berlin", 540, 1020)),
        ("Work Timings: 9:00 AM – 6:00 PM (Saudi Arabian Time Zone)", Hours("Asia/Riyadh", 540, 1080)),
        ("You need four hours of overlap with CET working hours.", Hours("Europe/Berlin", overlap=4)),
        ("Overlap of at least 3 hours with Eastern Time.", Hours("America/New_York", overlap=3)),
        ("Working hours overlap with CET or EST.", Hours()),
        ("Flexible working hours.", Hours()),
    ],
)
def test_hours(text, expected):
    assert read_hours(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("The base salary range is $120,000 - $150,000 per year.", Pay(120000, 150000, "USD", "year")),
        ("Salary: €65k–€80k", Pay(65000, 80000, "EUR", "year")),
        ("Pay range: CA$110,000 to CA$140,000", Pay(110000, 140000, "CAD", "year")),
        ("Compensation: 90,000 - 110,000", None),
        ("Salary $120,000 - $150,000 in Austin.\nSalary $140,000 - $180,000 in New York.", None),
        ("We grew revenue from $100,000 to $300,000.", None),
        ("$496 billion in sales", None),
    ],
)
def test_pay(text, expected):
    assert read_pay(text) == expected


def test_languages():
    assert read_facts("Fluent French (spoken and written) is mandatory.").languages == ["French"]
    assert read_facts("Fluent in English; German is a plus").languages == []
    assert read_facts("Sehr gut. German (C1) required.").languages == ["German"]


def test_odd_text_is_read_quickly():
    began = time.monotonic()
    for text in ("5" + " " * 5000 + "x", "Visa " * 2000, "$100,000 " * 1000, "- " * 4000, "a" * 8000):
        read_facts(text)
        read_pay(text)
        read_hours(text)
    assert time.monotonic() - began < 3


@pytest.mark.parametrize(
    ("text", "years"),
    [
        ("12+ years of experience in data platforms, with at least 6 years focused on architecture", 12),
        ("3+ years of experience as a data engineer and 8+ years of any software engineering experience", 8),
        ("One to two years of professional experience in data engineering", 1),
        ("Omkring 3 till 5 års erfarenhet inom data engineering", 3),
        ("Minst fem års erfarenhet inom datarelaterade roller", 5),
        ("Minst 5 års erfarenhet krävs\nVi ser gärna att du har 6–7 års erfarenhet", 5),
        ("Requirements\n3+ years in data platforms\nBest Place to Work 7 years in a row", 3),
        ("1+ years of hands-on experience in data engineering, ideally with large-scale systems", 1),
        ("Ideally 4 years of experience in data engineering", None),
        ("Minst 5 års relevant arbetslivserfarenhet, helst 10 år eller mer.", 5),
        (
            "Experience in Data Engineering: A minimum of 5 years of experience in data engineering, with exposure to cloud",
            5,
        ),
        ("Requirements\nBS or equivalent plus 8 years experience\nMS or equivalent plus 3 years experience", 8),
    ],
)
def test_years_in_real_wording(text, years):
    assert read_facts(text).years == years


def test_an_export_licence_is_not_a_visa():
    text = "The offer depends on your authorization to receive technology without sponsorship for an export license."
    assert read_facts(text).visa == "unstated"
    assert read_facts(text + " Visa sponsorship is not available.").visa == "not_offered"


@pytest.mark.parametrize(
    ("line", "kind"),
    [
        ("Startup experience", None),
        ("OLAP / high-throughput systems experience at scale", None),
        ("Previous consulting or client-facing experience", None),
        ("Experience in regulated environments preferred", None),
        ("Technical Skills & Experience", "must"),
        ("Minimum requirements for the role:", "must"),
        ("Helpful Experience", "nice"),
        ("Meritorious Skills", "nice"),
        ("We’d be impressed if you have", "nice"),
        ("Qualifications We Want (also, skills you’ll learn)", "nice"),
        ("An ideal candidate also has:", "nice"),
        ("Annual base salary range (excluding equity and bonus)", "other"),
    ],
)
def test_headings_seen_in_real_postings(line, kind):
    assert heading_of(line) == kind


def test_a_pay_range_on_its_own_line():
    assert read_pay("Annual range\n$153,000—$376,000 USD") == Pay(153000, 376000, "USD", "year")
    assert read_pay("$160,000 - $190,000 (CAD)") == Pay(160000, 190000, "CAD", "year")


@pytest.mark.parametrize(
    ("text", "visa"),
    [
        ("US employees are automatically covered under Acme-sponsored life insurance", "unstated"),
        ("Company Sponsored Conferences & Events", "unstated"),
        ("Visa sponsorship and green card support for qualified candidates.", "offered"),
        ("We are able to offer visa sponsorship for this role", "offered"),
        ("We are unable to sponsor candidates for this role", "not_offered"),
    ],
)
def test_visa_in_real_wording(text, visa):
    assert read_facts(text).visa == visa


def test_a_degree_is_only_noted_when_named():
    assert "degree" not in read_facts("You will be a master of pipelines. B2B experience.").mentions
    for text in ("Bachelor’s degree in CS", "BSc or similar", "Master's in statistics", "A degree in computer science"):
        assert "degree" in read_facts(text).mentions


def test_not_for_every_role_is_not_a_refusal():
    assert (
        read_facts(
            "Visa sponsorship: We do sponsor visas! However, we aren't able to sponsor visas for every role."
        ).visa
        == "offered"
    )
    assert read_facts("We aren't able to sponsor visas for every role.").visa == "unstated"
    assert read_facts("Unfortunately we cannot sponsor visas for any role.").visa == "not_offered"


def test_diversity_and_equity_is_not_stock():
    assert "equity" not in read_facts("Our commitment to diversity, equity and inclusion").mentions
    assert "equity" not in read_facts("diversity, equity, inclusion and belonging").mentions
    assert "equity" in read_facts("cash compensation, equity, and benefits").mentions


def test_a_region_is_not_a_time_zone():
    assert read_hours("Work across time zones with colleagues in the Americas and Asia Pacific") == Hours()
    assert read_hours("Overlap with time zones in Eastern Europe") == Hours()
