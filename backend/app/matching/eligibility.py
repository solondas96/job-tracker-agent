"""Decide where someone can live to do a job.

Sites often tag a job "worldwide" when the employer's own text says otherwise. So the text of the
posting is read as well, and it can narrow what the site claims. It widens an explicit list only when
it says that this very job can be done from anywhere.
"""

import re
from dataclasses import dataclass, field

from app.matching.places import countries_in_location, find_countries, place_pattern
from app.matching.text import sentences, shorten

PLACE = place_pattern()
# Up to a few words between the phrase and the place: "must be based in either the UK or Germany".
GAP = r"[^.;:\n]{0,60}?"

WORLDWIDE_WORD = re.compile(r"\b(worldwide|world[- ]wide|anywhere|global(ly)?|any country|all countries)\b", re.I)

WORLDWIDE_TEXT = re.compile(
    r"\b(work(ing)?|hire|hiring|recruit(ing)?|employ|live|based|located|remote(ly)?|apply)\b[^.;\n]{0,30}"
    r"\b(from )?(anywhere( in the world| on the planet| on earth)?|worldwide|globally|any country)\b"
    r"|\b(globally|worldwide|fully|100%)[- ](remote|distributed) (worldwide|globally|role|position)\b"
    r"|\bremote[ ,(–-]+(worldwide|global|anywhere)\b|\banywhere in the world\b",
    re.I,
)

# Said about this very job, so it outweighs a location list, which some employers fill with their hubs.
THIS_ROLE_WORLDWIDE = re.compile(
    r"\b(this|the) (role|position|job)\b[^.;\n]{0,40}\b(done|executed|performed|based|located|worked|open)\b"
    r"[^.;\n]{0,15}\b(globally|worldwide|anywhere(?! (in|within) (the )?(country|state|region))|any country)\b",
    re.I,
)
# "Work from anywhere for 30 days a year" is a travel perk.
TRAVEL_PERK = re.compile(r"\b(weeks?|days?|months?|policy|perks?|spend|travel\w*|holidays?)\b", re.I)

RESTRICTION = re.compile(
    r"(?:"
    # must be based in X / must reside in X
    rf"(?i:\b(?:must|need(?:s)? to|required to|have to|should|has to)\b[^.;\n]{{0,40}}\b"
    rf"(?:based|located|resid\w+|live|living|domiciled|work(?:ing)? from)\b[^.;:\n]{{0,25}}?\b(?:in|within|from)\b)"
    rf"{GAP}{PLACE}"
    # authorised to work in X
    rf"|(?i:\b(?:authori[sz]\w+|eligib\w+|right|permitted|legally able|permit)\b[^.;\n]{{0,25}}\bwork\b"
    rf"[^.;:\n]{{0,15}}?\b(?:in|within)\b){GAP}{PLACE}"
    # open only to candidates in X / we can only hire in X / considering candidates in X
    rf"|(?i:\b(?:only|exclusively|limited to|restricted to|currently)\b[^.;\n]{{0,45}}"
    rf"\b(?:hir\w+|consider\w*|accept\w*|open to|employ\w*|candidates?|applicants?|residents?|recruit\w*|available)\b)"
    rf"{GAP}{PLACE}"
    rf"|(?i:\b(?:open|available)(?: only)? to\b[^.;\n]{{0,30}}\b(?:candidates?|applicants?|residents?|people|those)\b"
    rf"[^.;\n]{{0,25}}\b(?:in|from|of|within)\b){GAP}{PLACE}"
    rf"|(?i:\b(?:candidates|applicants)\b (?:who are |that are |must be |should be )?"
    rf"(?:based|located|residing|living|in|from)\b){GAP}{PLACE}"
    # this role is remote within X / remote (X) / remote - X / remote in X
    rf"|(?i:\b(?:this|the) (?:role|position|job|opportunity)\b[^.;\n]{{0,60}}\b(?:in|within|across|from|to)\b)"
    rf" (?i:the |either )?{PLACE}"
    rf"|(?i:\bremote(?:ly)?)(?:\s*[(,–:-]\s*|\s+(?i:in|within|from|across)\s+(?i:the )?)"
    rf"(?i:within |only |anywhere in )?(?i:the )?{PLACE}"
    rf"|(?i:\banywhere (?:in|within|across) (?:the )?){PLACE}"
    # X only / X-based candidates / X residents
    rf"|{PLACE}[\s-]*(?i:only\b|based (?:candidates|applicants|only)|residents\b|citizens?\b|citizenship)"
    r")"
)

EXCLUSION = re.compile(
    r"\b(unable|not able|cannot|can't|can not|do not|don't|not currently|will not|won't|not)\b[^.;\n]{0,40}"
    r"\b(hire|hiring|employ|consider|accept|have [\w ]{0,20}teammates|recruit|engage|available|open)\b"
    r"|\b(except|excluding|with the exception of)\b",
    re.I,
)
VAGUE_EXCLUSION = re.compile(
    r"\b(countries|locations|jurisdictions|regions|places)\b[^.;\n]{0,30}\b(where|in which|that)\b[^.;\n]{0,20}"
    r"\b(we|cannot|can't|are not|aren't)\b[^.;\n]{0,40}\b(cannot|can't|not|unable)\b"
    r"|\b(select|certain|specific|approved|eligible|supported|limited (number|set|list) of) "
    r"(countries|locations|regions)\b"
    r"|\b(where|countries in which) we (have|operate|are) (an? )?(entity|entities|legal entit\w+|registered)\b",
    re.I,
)
TIMEZONE = re.compile(
    r"\b(overlap\w*|time ?zones?|working hours|business hours|core hours)\b[^.;\n]{0,80}"
    r"\b(EST|EDT|ET|CST|CDT|CT|PST|PDT|PT|CET|CEST|GMT|BST|UTC|IST|SGT|AEST|GST|Eastern|Pacific|Central"
    r"|European|US|U\.S\.|EMEA|APAC|Americas)\b"
    r"|\b(EST|ET|PST|PT|CET|GMT|UTC|IST)\b[^.;\n]{0,30}\b(overlap\w*|time ?zones?|hours)\b"
)
# "We have customers in..." and pay-range notes mention places without limiting candidates.
IRRELEVANT = re.compile(
    r"\b(salary|pay range|compensation range|base pay|equal opportunity|customers in|clients in|offices in"
    r"|benefits (for|in)|visa|sponsor)",
    re.I,
)


@dataclass(frozen=True)
class Eligibility:
    scope: str  # worldwide, restricted, unclear
    allowed: frozenset[str] = field(default_factory=frozenset)
    excluded: frozenset[str] = field(default_factory=frozenset)
    evidence: str = ""
    timezone_note: str = ""


def decide_office(workplace: str, locations: list[str], timezone_note: str = "") -> Eligibility:
    """For a job tied to a place: people can apply where the office is."""
    listed = set().union(*(countries_in_location(x) for x in locations)) if locations else set()
    where = shorten("; ".join(dict.fromkeys(x for x in locations if x)), 200) or "a place it does not name"
    evidence = {
        "hybrid": f"Partly in the office. Location: {where}",
        "onsite": f"At the workplace. Location: {where}",
    }.get(workplace, f"Location: {where}. The posting does not say whether remote work is possible.")
    return Eligibility(
        "restricted" if listed else "unclear", frozenset(listed), evidence=evidence, timezone_note=timezone_note
    )


def decide(
    *,
    site: str,
    title: str,
    locations: list[str],
    description: str,
    worldwide_claim: bool = False,
) -> Eligibility:
    """`locations` are the site's location fields. `worldwide_claim` means the site lists no limit."""
    location_text = "; ".join(dict.fromkeys(x for x in locations if x))
    listed = set().union(*(countries_in_location(x) for x in locations)) if locations else set()
    claims_worldwide = worldwide_claim or bool(WORLDWIDE_WORD.search(location_text))

    restrictions: list[tuple[set[str], str]] = []
    excluded: set[str] = set()
    exclusion_text = vague_text = worldwide_text = role_worldwide = timezone_note = ""

    title_limit = RESTRICTION.search(title) or re.search(rf"[(\[|–-]\s*(?i:the )?{PLACE}\s*[)\]]?\s*$", title)
    if title_limit:
        restrictions.append((find_countries(title_limit[0]), f"Title: {title}"))

    for sentence in sentences(description):
        if not timezone_note and TIMEZONE.search(sentence):
            timezone_note = shorten(sentence, 200)
        if not vague_text and VAGUE_EXCLUSION.search(sentence):
            vague_text = shorten(sentence)
            continue
        negative = EXCLUSION.search(sentence)
        if negative and "only" not in sentence.lower():
            places = find_countries(sentence[negative.start() :])
            if places:
                excluded |= places
                exclusion_text = exclusion_text or shorten(sentence)
                continue
        match = RESTRICTION.search(sentence)
        if match and not (IRRELEVANT.search(match[0]) or IRRELEVANT.match(sentence)):
            places = find_countries(sentence[match.start() :])
            if places:
                restrictions.append((places, shorten(sentence)))
                continue
        if TRAVEL_PERK.search(sentence):
            continue
        if not role_worldwide and THIS_ROLE_WORLDWIDE.search(sentence):
            role_worldwide = shorten(sentence)
        if not worldwide_text and WORLDWIDE_TEXT.search(sentence):
            worldwide_text = shorten(sentence)

    # "We cannot hire in India outside Bangalore" does not rule out a job that is listed in India.
    if listed and listed <= excluded:
        excluded, exclusion_text = set(), ""

    def result(scope: str, allowed: set[str], evidence: str) -> Eligibility:
        return Eligibility(scope, frozenset(allowed - excluded), frozenset(excluded), evidence, timezone_note)

    if role_worldwide and not restrictions and not vague_text:
        return result("worldwide", set(), exclusion_text or role_worldwide)

    # An explicit list of places from the site is the strongest signal. The text may narrow it.
    if listed and not claims_worldwide:
        for places, evidence in restrictions:
            if places < listed or (places & listed and len(places & listed) < len(listed)):
                return result("restricted", places & listed, evidence)
        return result("restricted", listed, f"Location on {site}: {shorten(location_text)}")

    if restrictions:
        # Several sentences can each name part of the list, so they are combined.
        allowed = set().union(*(places for places, _ in restrictions))
        return result("restricted", allowed, restrictions[0][1])

    if vague_text:
        return result("unclear", set(), vague_text)
    if worldwide_text:
        return result("worldwide", set(), exclusion_text or worldwide_text)
    if claims_worldwide:
        note = f"Listed as open worldwide on {site}, and the posting states no country limit."
        return result("worldwide", set(), exclusion_text or note)
    shown = shorten(location_text) or "none given"
    return result("unclear", set(), f"Says remote without naming a country. Location: {shown}")
