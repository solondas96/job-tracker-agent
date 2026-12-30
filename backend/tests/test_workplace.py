import pytest

from app.matching.workplace import (
    decide_employment,
    decide_workplace,
    named_employment,
    named_workplace,
    workplace_from_place,
)


@pytest.mark.parametrize(
    ("stated", "text", "expected"),
    [
        ("remote", "Build pipelines.", "remote"),
        ("remote", "You will be in our office 3 days a week.", "hybrid"),
        ("remote", "Teams meet at the office 2 days per quarter.", "remote"),
        ("remote", "We are a remote-first, but not remote-only company.", "remote"),
        ("remote", "Three days a week in the office, or remotely within the US.", "remote"),
        ("remote", "We embrace a hybrid work model.", "remote"),
        ("remote", "This role is hybrid from the Amsterdam area.", "hybrid"),
        ("remote", "Work from our office on a hybrid schedule or remotely.", "remote"),
        ("unstated", "#LI-Remote. We embrace a hybrid work model.", "remote"),
        ("unstated", "We work in a hybrid model.", "hybrid"),
        ("unstated", "Hybrid schedule: 2 days per week from the London office.", "hybrid"),
        ("unstated", "This role is on-site in Austin.", "onsite"),
        ("unstated", "Five days a week in the office.", "onsite"),
        ("unstated", "This position is fully remote.", "remote"),
        ("unstated", "#LI-Remote", "remote"),
        ("unstated", "#LI-Hybrid", "hybrid"),
        ("unstated", "This role is not remote.", "onsite"),
        ("unstated", "Experience with hybrid cloud and remote teams.", "unstated"),
        ("unstated", "You get 25 days of holiday and support from our office team.", "unstated"),
        ("unstated", "Build pipelines.", "unstated"),
        ("onsite", "Our remote role pays well. This position is fully remote.", "onsite"),
    ],
)
def test_workplace(stated, text, expected):
    assert decide_workplace(stated, text) == expected


def test_site_fields():
    values = ["Remote", "On-site", "OnSite", "Hybrid", "unspecified", "", None]
    assert [named_workplace(v) for v in values] == [
        "remote",
        "onsite",
        "onsite",
        "hybrid",
        "unstated",
        "unstated",
        "unstated",
    ]
    assert [workplace_from_place(v) for v in ("Remote - India", "Pune (Hybrid)", "Berlin")] == [
        "remote",
        "hybrid",
        "unstated",
    ]
    values = [
        "FullTime",
        "Full-time",
        "fulltime_permanent",
        "Employee",
        "Part Time",
        "Contractor",
        "Intern",
        "Temporary",
        "",
    ]
    expected = ["full_time"] * 4 + ["part_time", "contract", "internship", "contract", "unstated"]
    assert [named_employment(v) for v in values] == expected


@pytest.mark.parametrize(
    ("title", "text", "expected"),
    [
        ("Data Engineer (Contract)", "", "contract"),
        ("Data Engineering Intern", "", "internship"),
        ("Data Engineer", "Employment type: Full-time", "full_time"),
        ("Data Engineer", "This is a 12-month contract with a large bank.", "contract"),
        ("Data Engineer", "This is a full-time, permanent position.", "full_time"),
        ("Data Engineer", "You define data contracts and mentor interns.", "unstated"),
        ("Data Engineer", "Work with full-time and contract teams.", "unstated"),
    ],
)
def test_job_type(title, text, expected):
    assert decide_employment("unstated", title, text) == expected
