import pytest

from app.matching.eligibility import decide
from app.matching.places import find_countries
from app.matching.workplace import decide_workplace


def run(description="", locations=(), worldwide=False, title="Senior Data Engineer"):
    return decide(
        site="Board",
        title=title,
        locations=list(locations),
        description=description,
        worldwide_claim=worldwide,
    )


@pytest.mark.parametrize(
    ("kwargs", "inside", "outside"),
    [
        ({"locations": ["India"]}, {"IN"}, {"AE", "US"}),
        ({"locations": ["Remote, APAC"]}, {"IN", "SG"}, {"AE", "US"}),
        ({"locations": ["Remote - EMEA"]}, {"AE", "DE"}, {"IN", "US"}),
        ({"locations": ["United Arab Emirates (UAE)", "India"]}, {"AE", "IN"}, {"US"}),
        ({"locations": ["PHL - Remote"]}, {"PH"}, {"IN", "US"}),
        ({"locations": ["Remote-North & South America"]}, {"US", "BR", "AR"}, {"IN"}),
        ({"locations": ["Remote, US"]}, {"US"}, {"IN"}),
        ({"locations": ["Zwolle, Nederland"]}, {"NL"}, {"IN"}),
        (
            {
                "locations": ["Remote (India - Bangalore ONLY)"],
                "description": "We are not able to hire in India outside of Bangalore.",
            },
            {"IN"},
            {"US"},
        ),
        ({"locations": ["Remote - Austin, TX"]}, {"US"}, {"IN"}),
        ({"worldwide": True, "title": "Senior Data Engineer | remote (EU)"}, {"DE"}, {"IN", "GB"}),
        (
            {"worldwide": True, "description": "You must be authorized to work in the United States."},
            {"US"},
            {"IN"},
        ),
        ({"worldwide": True, "description": "Work from anywhere in the US."}, {"US"}, {"IN"}),
        (
            {
                "worldwide": True,
                "description": "We can only hire candidates based in Poland, Romania or India.",
            },
            {"PL", "RO", "IN"},
            {"US"},
        ),
        (
            {"worldwide": True, "description": "This role is open to candidates in Latin America."},
            {"BR"},
            {"IN"},
        ),
        ({"worldwide": True, "description": "Applicants must reside in the UK."}, {"GB"}, {"IN"}),
        (
            {"locations": ["Europe"], "description": "You must be based in Spain."},
            {"ES"},
            {"DE", "IN"},
        ),
    ],
)
def test_limited_to_places(kwargs, inside, outside):
    result = run(**kwargs)
    assert result.scope == "restricted"
    assert inside <= result.allowed
    assert not outside & result.allowed
    assert result.evidence


@pytest.mark.parametrize(
    "kwargs",
    [
        {"worldwide": True},
        {"locations": ["Worldwide"]},
        {"locations": ["Home based - Worldwide"]},
        {"locations": ["Remote"], "description": "Work from anywhere in the world."},
        {
            "locations": ["Anywhere in the World"],
            "description": "This is a global and fully remote role. "
            "You must have the right to work for the country you are based.",
        },
        {
            "worldwide": True,
            "description": "Our customers are in the United States. Join us and help us grow.",
        },
        {"worldwide": True, "description": "We have offices in London and Berlin."},
        {
            "worldwide": True,
            "description": "For US-based employees, the salary range is $150,000 to $200,000.",
        },
    ],
)
def test_open_worldwide(kwargs):
    assert run(**kwargs).scope == "worldwide"


@pytest.mark.parametrize(
    "kwargs",
    [
        {"locations": ["Remote"]},
        {"locations": []},
        {
            "worldwide": True,
            "description": "There's a small number of countries where we cannot have teammates based.",
        },
        {"worldwide": True, "description": "You can work remotely from select countries."},
    ],
)
def test_unclear(kwargs):
    assert run(**kwargs).scope == "unclear"


def test_excluded_country_is_recorded():
    result = run("Work from anywhere in the world. We are unable to hire in India or Pakistan.", worldwide=True)
    assert result.scope == "worldwide"
    assert result.excluded == {"IN", "PK"}
    assert "India" in result.evidence


def test_timezone_note():
    assert "EST" in run("You need 4 hours of overlap with EST.", worldwide=True).timezone_note


def test_pronoun_us_is_not_a_country():
    assert find_countries("Join us and tell us more") == set()
    assert find_countries("Based in the US or the U.S.") == {"US"}


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("You will spend 3 days per week in the office.", True),
        ("This is a hybrid role.", True),
        ("Fully remote, with a team offsite once a year.", False),
        ("Experience with hybrid cloud platforms.", False),
    ],
)
def test_office_requirement(text, expected):
    assert needs_office(text) is expected


def test_travel_perk_is_not_worldwide_hiring():
    perk = "Work from anywhere : Want to spend a month in Italy while working?"
    assert run(perk, ["Remote"]).scope == "unclear"


def test_role_open_globally_outweighs_a_list_of_hubs():
    hubs = ["United Kingdom", "Poland"]
    assert run("This role is remote and can be executed globally.", hubs).scope == "worldwide"
    assert run("This role can be done from anywhere in the US.", ["United States"]).scope == "restricted"
    assert run("Our products are used globally.", hubs).scope == "restricted"


def needs_office(text):
    return decide_workplace("remote", text) != "remote"
