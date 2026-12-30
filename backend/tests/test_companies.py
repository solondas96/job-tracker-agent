"""What a posting says about the company, the UK register, and the record made of each company."""

import pytest
import respx

from app.collector import sponsors
from app.collector.http import make_client
from app.collector.profiles import add_closed, list_companies
from app.collector.sponsors import PAGE, key_of, names_in, read_sponsors
from app.matching.companies import funding, intro, size
from app.site_data import Closed
from tests.test_collect import FakeFeed, raw, run

CSV = """"Organisation Name","Town/City","County","Type & Rating","Route"
"ACME (UK) LIMITED","London","","Worker (A rating)","Skilled Worker"
"Tiny Shop t/a Globex","Leeds","","Worker (A rating)","Skilled Worker"
"Circus Ltd","Leeds","","Temporary Worker (A rating)","Creative Worker"
"""


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (
            "About Acme\nAcme is a payments platform used by 3,000 shops. We move money safely. Join our team.",
            "Acme is a payments platform used by 3,000 shops. We move money safely.",
        ),
        (
            "We are looking for a data engineer.\nAt Acme, we build tools that help hospitals plan work.",
            "At Acme, we build tools that help hospitals plan work.",
        ),
        ("We are looking for an engineer to join Acme.\nYou will build pipelines.", ""),
        ("Requirements\nAcme is an equal opportunity employer and welcomes everyone.", ""),
    ],
)
def test_introduction(text, expected):
    assert intro("Acme, Inc.", text) == expected


def test_size_and_funding_are_only_the_companys_own():
    assert size(
        "Acme", "Trusted by companies with 5,000 employees.\nWe have over 1,200 employees in 12 countries."
    ).startswith("We have over")
    assert size("Acme", "You will lead a team of 5 engineers.") == ""
    assert funding("Acme", "We raised $40M in Series B funding.") and not funding(
        "Acme", "Experience at a Series B startup is a plus."
    )


def test_register_names():
    assert names_in(CSV) == {"acme", "globex", "tinyshop"}
    assert key_of("Acme UK Ltd") == key_of("Acme") == "acme"
    assert key_of("Ukraine Relief") == "ukrainerelief"


@respx.mock
def test_register_is_found_through_its_page_and_a_broken_one_is_ignored(monkeypatch):
    monkeypatch.setattr(sponsors, "ENOUGH", 2)
    page = respx.get(PAGE).respond(
        json={"details": {"attachments": [{"url": "https://x/r.pdf"}, {"url": "https://x/r.csv"}]}}
    )
    file = respx.get("https://x/r.csv").respond(content=CSV.encode("utf-8-sig"))
    with make_client() as client:
        assert "acme" in read_sponsors(client)
        file.respond(content=b"Name\nAcme")
        assert read_sponsors(client) is None
        page.respond(404)
        assert read_sponsors(client) is None


def test_company_records():
    about = "Acme is a payments platform for small shops."
    employer = FakeFeed(
        "greenhouse:acme",
        [raw("1", description=f"{about}\nWe have 300 employees.", locations=["London, UK"])],
        employer=True,
    )
    other = FakeFeed(
        "himalayas", [raw("2", company="Acme, Inc.", title="Lead Data Engineer"), raw("3", company="Globex")]
    )
    first = run(None, employer, other)
    acme, globex = first.companies
    assert (acme.id, acme.names, acme.about, acme.url) == ("acme", ["Acme", "Acme, Inc."], about, "https://x/1")
    assert (acme.size, globex.about) == ("We have 300 employees.", "")

    # The employer's site is down: what it said stays. Globex has no jobs left and goes.
    employer.error = Exception("down")
    second = run(
        first,
        employer,
        FakeFeed("himalayas", [raw("2", company="Acme, Inc.", title="Lead Data Engineer")], closed=["3"]),
    )
    assert [(c.id, c.about) for c in second.companies] == [("acme", about)]

    # Only a company with a job in the UK is looked up, and an unread register keeps the last answer.
    with_register = list_companies(first.jobs, {}, first.companies, {"acme", "globex"})
    assert [c.uk_sponsor for c in with_register] == [True, False]
    assert [c.uk_sponsor for c in list_companies(first.jobs, {}, with_register, None)] == [True, False]

    closed = [
        Closed(company="ACME", title="x", countries=[], first_seen_on="2026-12-01", closed_on=f"2026-12-{d}")
        for d in (11, 21, 31)
    ]
    add_closed(with_register, closed)
    assert [(c.closed, c.days_open) for c in with_register] == [(3, 20), (0, None)]


def test_slogans_and_clients_are_not_facts_about_the_company():
    assert intro("Acme AB", "Vi läser alla ansökningar, AI filtrerar inte din ansökan.") == ""
    assert intro(
        "Acme", "About us\nShape a brighter financial future together today.\nWe build tools for small banks."
    ) == ("We build tools for small banks.")
    assert intro(
        "Acme",
        "Acme is a metrics driven company and data is key.\nAcme runs payment terminals for small shops in Kenya.",
    ) == ("Acme runs payment terminals for small shops in Kenya.")
    assert intro("Acme", "About us\nThat pushes people like us, and it deepens our need for good colleagues.") == ""
    assert intro("Acme", "At Acme, we empower our talented, inclusive and curious teams to innovate.") == ""
    assert funding("Acme", "Backed by licences in 40+ markets, we make it simple for our partners to grow.") == ""
    assert funding("Acme", "We are backed by Foundry Ventures and others.")
    assert size("Level Recruitment AB", "We have over 1,800 employees.") == ""


def test_its_own_section_may_use_any_verb():
    text = "Northwind moves fresh food from farms to shops."
    assert intro("Northwind", f"About Northwind\n{text}") == text
