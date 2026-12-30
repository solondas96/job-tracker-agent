"""Turn place names in job postings into ISO country codes."""

import re
from functools import lru_cache

import pycountry

EU = set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split())
EUROPE = EU | set("GB CH NO IS LI UA RS BA ME MK AL MD BY AD MC SM XK TR GE AM".split()) - {"XK"}
GCC = set("AE SA QA KW BH OM".split())
MIDDLE_EAST = GCC | set("IL JO LB IQ TR EG YE PS IR SY".split())
NORTH_AFRICA = set("EG MA TN DZ LY".split())
AFRICA = NORTH_AFRICA | set(
    "NG KE GH ZA ET UG TZ RW SN CI CM ZW ZM BW NA MU AO MZ MW MG ML BF NE TD SD SS SO DJ ER BI BJ TG SL LR"
    " GN GW GM CV GA CG CD CF GQ ST SC KM LS SZ MR".split()
)
SOUTH_ASIA = set("IN PK BD LK NP BT MV".split())
SOUTHEAST_ASIA = set("SG MY TH VN ID PH KH LA MM BN TL".split())
ASIA = SOUTH_ASIA | SOUTHEAST_ASIA | set("CN HK TW JP KR MN MO KZ UZ KG TJ TM AZ".split())
OCEANIA = set("AU NZ FJ PG".split())
LATAM = set("MX BR AR CL CO PE UY PY BO EC VE CR PA GT HN SV NI DO CU PR".split())
NORTH_AMERICA = {"US", "CA", "MX"}
CARIBBEAN = set("JM TT BB BS HT DO CU PR".split())

REGIONS: dict[str, set[str]] = {
    "european union": EU,
    "european economic area": EU | {"NO", "IS", "LI"},
    "eastern europe": set("PL RO BG CZ SK HU UA RS HR SI LT LV EE MD BA ME MK AL".split()),
    "central europe": set("PL CZ SK HU AT DE CH SI".split()),
    "western europe": set("GB IE FR DE NL BE LU AT CH ES PT IT".split()),
    "europe": EUROPE,
    "nordics": set("SE NO DK FI IS".split()),
    "scandinavia": set("SE NO DK".split()),
    "middle east": MIDDLE_EAST,
    "north africa": NORTH_AFRICA,
    "africa": AFRICA,
    "south asia": SOUTH_ASIA,
    "southeast asia": SOUTHEAST_ASIA,
    "south east asia": SOUTHEAST_ASIA,
    "asia pacific": ASIA | OCEANIA,
    "asia-pacific": ASIA | OCEANIA,
    "asia": ASIA,
    "oceania": OCEANIA,
    "latin america": LATAM,
    "south america": set("BR AR CL CO PE UY PY BO EC VE".split()),
    "central america": set("CR PA GT HN SV NI BZ".split()),
    "north america": NORTH_AMERICA,
    "northern america": {"US", "CA"},
    "north & south america": LATAM | NORTH_AMERICA | CARIBBEAN,
    "north and south america": LATAM | NORTH_AMERICA | CARIBBEAN,
    "americas": LATAM | NORTH_AMERICA | CARIBBEAN,
    "caribbean": CARIBBEAN,
}
# Abbreviations are matched in capitals only, so "us" and "eu" inside other words never count.
ABBREVIATIONS: dict[str, set[str]] = {
    "EU": EU,
    "EEA": EU | {"NO", "IS", "LI"},
    "EMEA": EUROPE | MIDDLE_EAST | AFRICA,
    "MENA": MIDDLE_EAST | NORTH_AFRICA,
    "GCC": GCC,
    "CEE": REGIONS["eastern europe"],
    "DACH": {"DE", "AT", "CH"},
    "APAC": ASIA | OCEANIA,
    "APJ": ASIA | OCEANIA,
    "ANZ": {"AU", "NZ"},
    "SEA": SOUTHEAST_ASIA,
    "LATAM": LATAM,
    "LatAm": LATAM,
    "AMER": LATAM | NORTH_AMERICA,
    "NAMER": {"US", "CA"},
    "US": {"US"},
    "USA": {"US"},
    "U.S.": {"US"},
    "U.S.A.": {"US"},
    "UK": {"GB"},
    "U.K.": {"GB"},
    "UAE": {"AE"},
    "KSA": {"SA"},
}
ALIASES: dict[str, str] = {
    "united states of america": "US",
    "united states": "US",
    "america": "US",
    "united kingdom": "GB",
    "great britain": "GB",
    "england": "GB",
    "scotland": "GB",
    "wales": "GB",
    "northern ireland": "GB",
    "united arab emirates": "AE",
    "emirates": "AE",
    "dubai": "AE",
    "abu dhabi": "AE",
    "sharjah": "AE",
    "saudi arabia": "SA",
    "riyadh": "SA",
    "jeddah": "SA",
    "doha": "QA",
    "south korea": "KR",
    "korea": "KR",
    "russia": "RU",
    "vietnam": "VN",
    "taiwan": "TW",
    "iran": "IR",
    "syria": "SY",
    "moldova": "MD",
    "bolivia": "BO",
    "venezuela": "VE",
    "tanzania": "TZ",
    "laos": "LA",
    "czech republic": "CZ",
    "czechia": "CZ",
    "turkey": "TR",
    "türkiye": "TR",
    "the netherlands": "NL",
    "holland": "NL",
    "ivory coast": "CI",
    "macedonia": "MK",
    "palestine": "PS",
    "brasil": "BR",
    "deutschland": "DE",
    "españa": "ES",
    "méxico": "MX",
    "nederland": "NL",
    "belgië": "BE",
    "belgique": "BE",
    "österreich": "AT",
    "schweiz": "CH",
    "suisse": "CH",
    "svizzera": "CH",
    "italia": "IT",
    "polska": "PL",
    "sverige": "SE",
    "norge": "NO",
    "danmark": "DK",
    "suomi": "FI",
    "česko": "CZ",
    "slovensko": "SK",
    "magyarország": "HU",
    "românia": "RO",
    "ελλάδα": "GR",
    "україна": "UA",
    "perú": "PE",
    "panamá": "PA",
    # India
    "bharat": "IN",
    "bangalore": "IN",
    "bengaluru": "IN",
    "hyderabad": "IN",
    "mumbai": "IN",
    "pune": "IN",
    "chennai": "IN",
    "new delhi": "IN",
    "delhi": "IN",
    "gurgaon": "IN",
    "gurugram": "IN",
    "noida": "IN",
    "kolkata": "IN",
    "ahmedabad": "IN",
    "jaipur": "IN",
    "kochi": "IN",
    "indore": "IN",
    "karnataka": "IN",
    "maharashtra": "IN",
    "telangana": "IN",
    "tamil nadu": "IN",
    "trivandrum": "IN",
    "coimbatore": "IN",
    # Large hubs that often appear without a country
    "new york": "US",
    "san francisco": "US",
    "bay area": "US",
    "seattle": "US",
    "austin": "US",
    "boston": "US",
    "chicago": "US",
    "los angeles": "US",
    "denver": "US",
    "atlanta": "US",
    "washington dc": "US",
    "washington, d.c.": "US",
    "san diego": "US",
    "san jose": "US",
    "palo alto": "US",
    "mountain view": "US",
    "miami": "US",
    "dallas": "US",
    "houston": "US",
    "philadelphia": "US",
    "phoenix": "US",
    "portland": "US",
    "salt lake city": "US",
    "nyc": "US",
    "toronto": "CA",
    "vancouver": "CA",
    "montreal": "CA",
    "ottawa": "CA",
    "calgary": "CA",
    "london": "GB",
    "manchester": "GB",
    "edinburgh": "GB",
    "bristol": "GB",
    "dublin": "IE",
    "cork": "IE",
    "berlin": "DE",
    "munich": "DE",
    "hamburg": "DE",
    "cologne": "DE",
    "frankfurt": "DE",
    "paris": "FR",
    "amsterdam": "NL",
    "utrecht": "NL",
    "rotterdam": "NL",
    "madrid": "ES",
    "barcelona": "ES",
    "lisbon": "PT",
    "porto": "PT",
    "milan": "IT",
    "rome": "IT",
    "zurich": "CH",
    "geneva": "CH",
    "vienna": "AT",
    "stockholm": "SE",
    "copenhagen": "DK",
    "oslo": "NO",
    "helsinki": "FI",
    "warsaw": "PL",
    "krakow": "PL",
    "kraków": "PL",
    "wroclaw": "PL",
    "prague": "CZ",
    "brno": "CZ",
    "budapest": "HU",
    "bucharest": "RO",
    "sofia": "BG",
    "belgrade": "RS",
    "athens": "GR",
    "tallinn": "EE",
    "vilnius": "LT",
    "riga": "LV",
    "kyiv": "UA",
    "istanbul": "TR",
    "tel aviv": "IL",
    "cairo": "EG",
    "lagos": "NG",
    "nairobi": "KE",
    "cape town": "ZA",
    "johannesburg": "ZA",
    "tokyo": "JP",
    "seoul": "KR",
    "beijing": "CN",
    "shanghai": "CN",
    "shenzhen": "CN",
    "taipei": "TW",
    "bangkok": "TH",
    "jakarta": "ID",
    "manila": "PH",
    "kuala lumpur": "MY",
    "ho chi minh city": "VN",
    "hanoi": "VN",
    "sydney": "AU",
    "melbourne": "AU",
    "brisbane": "AU",
    "perth": "AU",
    "auckland": "NZ",
    "wellington": "NZ",
    "são paulo": "BR",
    "sao paulo": "BR",
    "rio de janeiro": "BR",
    "buenos aires": "AR",
    "bogotá": "CO",
    "bogota": "CO",
    "medellín": "CO",
    "medellin": "CO",
    "santiago": "CL",
    "lima": "PE",
    "mexico city": "MX",
    "guadalajara": "MX",
    "montevideo": "UY",
}
US_STATES = (
    "alabama alaska arizona arkansas california colorado connecticut delaware florida hawaii idaho illinois"
    " indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi"
    " missouri montana nebraska nevada ohio oklahoma oregon pennsylvania tennessee texas utah vermont"
    " virginia washington wisconsin wyoming"
).split() + [
    "new hampshire",
    "new jersey",
    "new mexico",
    "north carolina",
    "north dakota",
    "rhode island",
    "south carolina",
    "south dakota",
    "west virginia",
]
CA_PROVINCES = ["ontario", "quebec", "british columbia", "alberta", "manitoba", "saskatchewan", "nova scotia"]
US_STATE_CODES = set(
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH"
    " OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split()
)
# "Georgia" is a US state far more often than a country in these feeds, so it is left undecided.
AMBIGUOUS = {"georgia", "jersey", "guernsey", "niger", "chad", "mali", "guinea", "togo", "oman"} - {"oman"}


@lru_cache
def _names() -> dict[str, set[str]]:
    names: dict[str, set[str]] = {}
    for country in pycountry.countries:
        for attribute in ("name", "common_name"):
            name = getattr(country, attribute, None)
            if name:
                names[name.lower()] = {country.alpha_2}
    for name in AMBIGUOUS:
        names.pop(name, None)
    names.update({state: {"US"} for state in US_STATES})
    names.update({province: {"CA"} for province in CA_PROVINCES})
    names.update({alias: {code} for alias, code in ALIASES.items()})
    names.update(REGIONS)
    return names


@lru_cache
def _pattern() -> re.Pattern[str]:
    names = "|".join(re.escape(n) for n in sorted(_names(), key=len, reverse=True))
    short = "|".join(re.escape(a) for a in sorted(ABBREVIATIONS, key=len, reverse=True))
    return re.compile(rf"(?<!\w)(?<![Nn]on-)(?:(?P<name>(?i:{names}))|(?P<short>{short}))(?!\w)")


def place_pattern() -> str:
    """The same pattern as a string, without groups, to embed in larger expressions."""
    return _pattern().pattern.replace("?P<name>", "?:").replace("?P<short>", "?:")


def find_countries(text: str) -> set[str]:
    found: set[str] = set()
    for match in _pattern().finditer(text):
        if match["name"]:
            found |= _names()[match["name"].lower()]
        else:
            found |= ABBREVIATIONS[match["short"]]
    return found


def countries_in_location(text: str) -> set[str]:
    """Like find_countries, and also understands "Austin, TX" style locations."""
    found = find_countries(text)
    if not found:
        for code in re.findall(r"\b[A-Z]{3}\b", text):  # "PHL - Remote"
            country = pycountry.countries.get(alpha_3=code)
            if country:
                found.add(country.alpha_2)
    if not found:
        codes = re.findall(r"(?:^|,\s*|-\s+)([A-Z]{2})(?=$|[\s;,|)/])", text)
        if any(code in US_STATE_CODES for code in codes):
            found = {"US"}
    return found


def is_whole_place(text: str) -> bool:
    """True for a country or region by itself, false for a city or state."""
    name = text.strip().removeprefix("the ")
    if name in ABBREVIATIONS or name.lower() in REGIONS:
        return True
    codes = _names().get(name.lower(), set())
    if len(codes) != 1:
        return False
    country = pycountry.countries.get(alpha_2=next(iter(codes)))
    spellings = {
        country.name.lower(),
        getattr(country, "common_name", "").lower(),
        country_name(country.alpha_2).lower(),
    }
    return name.lower() in spellings


def country_name(code: str) -> str:
    short = {"US": "United States", "GB": "United Kingdom", "AE": "United Arab Emirates"}
    if code in short:
        return short[code]
    country = pycountry.countries.get(alpha_2=code)
    return getattr(country, "common_name", None) or country.name if country else code
