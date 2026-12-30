"""Facts stated in a posting: which skills are musts, years of experience, visa, relocation, hours, pay.

Everything here is read from the employer's own words. A fact that is not stated stays empty, never guessed.
"""

import re
from dataclasses import dataclass, field

from app.matching.skills import find_skills
from app.matching.text import sentences, shorten

OFFERED, NOT_OFFERED, UNSTATED = "offered", "not_offered", "unstated"


def rx(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.I)


# Headings. The first kind that fits a short line wins, so "Preferred qualifications" is not a must.
HEADINGS = [
    ("other", rx(r"salary|compensation|benefits|perks|pay range")),
    (
        "nice",
        rx(
            r"nice[- ]to[- ]ha|good[- ]to[- ]have|bonus|preferred|desir(?:ed|able)|\ba plus\b|^plus(?:es)?\b|\bplus(?:es)?:?$|extra credit|helpful|merit(?:orious)?\b"
            r"|(?:even )?better if|stand out|great to have|optional|would be (?:nice|great)|impressed if|we(?:'|’)?d? (?:want|love)$|qualifications we want|\balso ha(?:s|ve)\b|von vorteil|meriterande"
        ),
    ),
    ("must", rx(r"^(?:minimum|basic|key|core|job|role)? ?(?:requirements|qualifications)\b")),
    (
        "other",
        rx(
            r"responsibilit|what you(?:'|’)?(?:ll| will) (?:do|be doing|work|own|build|get|gain|learn)|your (?:tasks|mission|impact)|key duties"
            r"|day[- ]to[- ]day|about (?:us|the (?:company|team|role|job|position))|who we are|benefits|perks|what we offer|we offer"
            r"|what(?:'|’)s in it|why (?:join|work|us|you)|compensation|salary|(?:interview|hiring|application|recruitment) process"
            r"|how to apply|equal opportunit|diversity|our (?:values|culture|mission|stack|team)|the (?:role|team|opportunity|company)\b"
            r"|tech(?:nology|nical)? stack|deine aufgaben|ihre aufgaben|wir bieten|arbetsuppgifter|vi erbjuder|additional information"
        ),
    ),
    (
        "must",
        rx(
            r"requirement|required|qualification|must[- ]ha|what you(?:'|’)?(?:ll| will)? (?:need|bring|have)|what we(?:'|’)?(?:re| are)? (?:look|need|expect)"
            r"|who you are|about you|you(?:'|’)?(?: ha)?ve\b|you have|you bring|your (?:profile|background|skills|experience|expertise)"
            r"|(?:skills|experience|expertise)\b|ideal candidate|looking for|you(?:'|’)?ll need|you are\b|essential|dein profil|ihr profil"
            r"|vi söker|kvalifikation|to succeed|what it takes"
        ),
    ),
]
NICE_SENTENCE = rx(
    r"\b(?:is|are|as|be|considered)? ?an? (?:strong |big |huge |real |definite |distinct )?(?:plus|bonus|advantage|asset)\b|nice[- ]to[- ]have|good[- ]to[- ]have"
    r"|\bpreferred\b|\bpreferably\b|\bdesirable\b|\bbonus(?: points)?\b|\bideally\b|\badvantageous\b|von vorteil|meriterande|\bgärna\b"
)
# "Skills & experience" is a heading, "Startup experience" is an item in a list.
SKILL_WORD = rx(r"skills|experience|expertise")
SKILL_HEADING = rx(
    r"(?:your|the|and|&|/|,|required|essential|relevant|technical|soft|hard|key|core|main|professional|work|personal|education|knowledge|qualifications|requirements"
    r"|necessary|mandatory|minimum|basic|skills|experiences?|expertise|competenc(?:e|ies)|abilities|background|\s)+"
)
BULLET = re.compile(r"^[\s•·▪●◦*–—-]+")


def tidy(text: str) -> str:
    """Single spaces. Long runs of them, which some sites send, would make the patterns below very slow."""
    return re.sub(r"[^\S\n]+", " ", text)


def heading_of(line: str) -> str | None:
    text = BULLET.sub("", line).strip()
    if BULLET.match(line) or len(text) > 80 or len(text.split()) > 10 or text.endswith((".", ";", ",")):
        return None
    kind = next((name for name, pattern in HEADINGS if pattern.search(text)), None)
    if text.endswith(":") or kind is None:
        return kind
    # "Experience with Spark" and "Databricks is a plus" are items in a list, not its heading.
    if find_skills(text) or (kind == "nice" and re.search(r"\b(is|are|would be) (an?|considered)\b", text, re.I)):
        return None
    if (
        kind == "nice"
        and len(text.split()) > 2
        and re.search(r"\b(preferred|desired|desirable|plus|bonus)$", text, re.I)
    ):
        return None
    if (
        kind == "must"
        and SKILL_WORD.search(text)
        and not (
            SKILL_HEADING.fullmatch(text)
            or re.search(r"\b(you|we|your|must|required|essential|mandatory)\b", text, re.I)
        )
    ):
        return None
    if kind == "must" and re.search(r"\d|\b(with|in|of|using)\b", text):
        return None
    return kind


def split_skills(description: str) -> tuple[list[str], list[str]]:
    """Skills in the must-have lists, and skills named only as nice to have."""
    must: dict[str, None] = {}
    nice: dict[str, None] = {}
    other: dict[str, None] = {}
    section = "other"
    for line in description.splitlines():
        section = heading_of(line) or section
        for sentence in sentences(line):
            # In "Airflow or Dagster; Databricks is a plus" only the last part is optional.
            for part in sentence.split(";"):
                wanted = "nice" if NICE_SENTENCE.search(part) else section
                {"must": must, "nice": nice, "other": other}[wanted].update(dict.fromkeys(find_skills(part)))
    return list(must), [s for s in nice if s not in must and s not in other]


NUMBER = {w: i for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve".split(), 1)}
SWEDISH = {w: i for i, w in enumerate("två tre fyra fem sex sju åtta nio tio".split(), 2)}
COUNT = {"zero": 0, **NUMBER, **SWEDISH}
COUNTS = "|".join(COUNT)
WISH = rx(r"\b(?:ideally|preferably|gärna|helst|idealerweise|vorzugsweise)\b")
YEARS = rx(
    rf"(?<![\d.,$€£-])\b(\d{{1,2}}|{COUNTS})\s*(?:\(\d{{1,2}}\)\s*)?\+?\s*(?:(?:-|–|—|to|till)\s*(?:\d{{1,2}}|{COUNTS})\s*\+?)?\s*"
    r"(?:or more |plus )?(?:years?|yrs?|jahre?|års?)\b"
)
EXPERIENCE = rx(
    r"experien|expertise|erfahrung|erfarenhet|background|track record|\bexp\b|\bas an? [\w ]{0,30}(?:engineer|architect|developer|lead)|working (?:with|in|as)"
    r"|\bin (?:data|software|an? )|hands[- ]on|building|designing|professional"
)
DEGREE = rx(r"\bmaster|\bbachelor|\bph\.?d|\bdegree\b|\b[bm]\.?sc?\b")
NOT_YOURS = rx(
    r"years? of age|years? old|over the (?:last|past|next)|(?:last|past|next|first|every|for (?:over|more than|nearly|almost)) (?:\w+ )?\d|founded|since \d{4}"
    r"|\bour (?:\d|company|team|clients)|\bwe(?:'|’)?(?:ve| have| bring| are)\b|vesting|warranty|contract|anniversar|sabbatical|after \d|parental|per year"
    r"|\bthe company\b|combined|in a row|best (?:place|workplace|compan)"
)


def years_needed(description: str) -> tuple[int | None, str]:
    """The highest minimum asked for, except that "5 with a master's, 8 without" is a choice, so there the lowest counts."""
    best, why = None, ""
    section = "other"
    for line in description.splitlines():
        section = heading_of(line) or section
        for sentence in sentences(line):
            if section == "nice" or NOT_YOURS.search(sentence):
                continue
            # "4+ years, ideally in finance" asks for four. "Ideally 4 years" asks for none.
            wish = WISH.search(sentence)
            if wish:
                sentence = sentence[: wish.start()]
            elif NICE_SENTENCE.search(sentence):
                continue
            found = [COUNT[m[1].lower()] if m[1].lower() in COUNT else int(m[1]) for m in YEARS.finditer(sentence)]
            found = [n for n in found if 0 < n <= 20]
            if not found or not (EXPERIENCE.search(sentence) or section == "must"):
                continue
            asked = min(found) if DEGREE.search(sentence) else max(found)
            if asked > (best or 0):
                best, why = asked, shorten(sentence, 160)
    return best, why


NO = (
    r"(?:\bnot?\b|\bunable\b|\bcannot\b|\bcan(?:'|’)?t\b|\bwon(?:'|’)?t\b|\bdon(?:'|’)?t\b|\bdoesn(?:'|’)?t\b|\bisn(?:'|’)?t\b|\baren(?:'|’)?t\b"
    r"|\bwithout\b|\bunfortunately\b|\bnever\b|\bineligible\b|\bnor\b)"
)
SPONSOR = r"(?:sponsor(?:s|ed|ing|ship)?\b|\bvisas?\b|\bwork permits?\b)"
HELP = r"(?:offer|provid|support|assist|help|available|cover|sponsor|packages?|bonus|allowance|budget|stipend|reimburse|paid|possible|open to|eligible)\w*"
# "Company-sponsored insurance" is common, so an offer has to name the visa, or sponsorship itself.
SPONSOR_YES = r"(?:\bvisas?\b|\bwork permits?\b|\bgreen cards?\b|\bh-?1b\b|\bimmigration\b|\bsponsorship\b)"
VISA_HINT = rx(SPONSOR)
VISA_NO = rx(
    rf"{NO}[^.;\n]{{0,90}}{SPONSOR}|{SPONSOR}[^.;\n]{{0,60}}(?:{NO}|:\s*no\b)|(?:must|need to|required to)[^.;\n]{{0,60}}(?:valid|existing|own|current) (?:work )?(?:visa|permit)"
)
VISA_YES = rx(
    rf"{SPONSOR_YES}[^.;\n]{{0,50}}\b{HELP}|\b(?:offer|provid|support|assist|help|cover|arrang|handl|will|can|do|happy to|able to|open to)\w*\b[^.;\n]{{0,40}}{SPONSOR_YES}|\bwe (?:do |can |will )?sponsor (?:\w+ )?visas?\b"
    rf"|^\W*(?:visa|work permit)[\w &,/+-]{{0,40}}(?:sponsorship|support|assistance|help)\W*$|{SPONSOR_YES}[^.;\n]{{0,25}}:\s*yes"
)
# Working on visas, or a payment card, is not an offer.
VISA_OTHER = rx(
    r"mastercard|\bvisa (?:inc|card|and|direct|u\.s\.a)\b|executive sponsor|sponsor(?:s|ed)? (?:by|of|events)|stakeholder|project sponsor|business sponsor"
    r"|sponsored (?:health|medical|benefit|training|events?|401|pension|plan|cert|learning)|(?:company|employer)[- ]sponsored|(?:will you|do you|would you)[^.\n]{0,40}requir"
    r"|sponsorship (?:deals|sales)"
)
# Export rules speak of sponsoring a licence, which says nothing about a visa.
EXPORT = rx(r"sponsor\w* (?:for|of) an? export licen[cs]e")
MOVE_HINT = rx(r"\brelocat\w*")
MOVE_NO = rx(rf"{NO}[^.;\n]{{0,90}}\brelocat|\brelocat\w*[^.;\n]{{0,60}}(?:{NO}|:\s*no\b)")
MOVE_YES = rx(
    rf"\brelocat\w*[^.;\n]{{0,45}}\b{HELP}|\b(?:offer|provid|support|assist|help|cover|pay|paid|generous|includ)\w*\b[^.;\n]{{0,45}}\brelocat"
    r"|\brelocation[^.;\n]{0,25}:\s*yes"
)
MOVE_OTHER = rx(
    r"(?:willing|able|ready|open|prepared|plan\w*|requir\w*|need|must)(?: \w+){0,3} (?:to )?relocat|relocat\w* (?:services|industry|company)"
)


def offer(description: str, hint, no, yes, other) -> tuple[str, str]:
    """Whether help is offered, with the sentence. When a posting says both, "not offered" wins, to be safe."""
    found = (UNSTATED, "")
    for sentence in sentences(EXPORT.sub("", description)):
        if not hint.search(sentence):
            continue
        if no.search(sentence) and not re.search(r"\bnot only\b", sentence, re.I):
            # "Not for every role" is neither a yes nor a no.
            if re.search(r"\b(?:every|all) (?:\w+ )?(?:roles?|positions?|candidates?|jobs?)\b", sentence, re.I):
                continue
            return NOT_OFFERED, shorten(sentence, 220)
        if found[0] == UNSTATED and yes.search(sentence) and not other.search(sentence):
            found = OFFERED, shorten(sentence, 220)
    return found


ZONES = {
    "Europe/Berlin": r"CET|CEST|Central European|Berlin|Paris|Amsterdam|Madrid|Warsaw|Stockholm",
    "Europe/London": r"GMT|BST|London|UK(?: time| hours| business| working)",
    "Asia/Kolkata": r"IST|India(?:n)? (?:time|standard|hours|business)",
    "Asia/Dubai": r"GST|Gulf|Dubai|UAE (?:time|hours)",
    "Asia/Riyadh": r"Saudi Arabian?|AST",
    "Asia/Singapore": r"SGT|Singapore",
    "Australia/Sydney": r"AEST|AEDT|Sydney",
    "America/New_York": r"EST|EDT|ET|Eastern(?! Europe)",
    "America/Chicago": r"CST|CDT|CT|Central(?! Europe)",
    "America/Denver": r"MST|MDT|MT|Mountain",
    "America/Los_Angeles": r"PST|PDT|PT|(?<!Asia )(?<!Asia-)Pacific",
    "UTC": r"UTC(?! ?[+-]?\d)",
}
ZONE_WORDS = {name: re.compile(rf"\b(?:{words})\b") for name, words in ZONES.items()}
CLOCK = r"(\d{1,2})(?:[:.](\d\d))?\s*([ap]\.?m\.?)?"
SPAN = rx(rf"(?<![\d$€£]){CLOCK}\s*(?:-|–|—|to|until|and)\s*{CLOCK}(?!\s*(?:%|days?|weeks?|years?|months?|hours?))")
OVERLAP = rx(
    r"(\d|"
    + "|".join(list(NUMBER)[:8])
    + r")\+?\s*(?:-|–|to)?\s*\d?\s*\+?\s*(?:hours?|hrs?)\b[^.;\n]{0,40}\boverlap|\boverlap\w*[^.;\n]{0,40}?\b(\d|"
    + "|".join(list(NUMBER)[:8])
    + r")\+?\s*(?:hours?|hrs?)\b"
)


@dataclass(frozen=True)
class Hours:
    zone: str = ""
    start: int | None = None  # minutes after midnight there
    end: int | None = None
    overlap: int | None = None


def read_hours(note: str) -> Hours:
    """From the sentence on working hours. Only a sentence naming exactly one time zone can be converted."""
    note = tidy(note)
    zones = [name for name, words in ZONE_WORDS.items() if words.search(note)]
    zone = zones[0] if len(zones) == 1 else ""
    overlap = OVERLAP.search(note)
    count = next((g for g in overlap.groups() if g), "") if overlap else ""
    start = end = None
    span = SPAN.search(note)
    if span and zone:
        h1, m1, a1, h2, m2, a2 = span.groups()
        start, end = minutes(h1, m1, a1), minutes(h2, m2, a2)
        if (
            (a2 and not a1)
            or start is None
            or end is None
            or not (a1 or a2 or (m1 and m2))
            or not 120 <= (end - start) % 1440 <= 840
        ):
            start = end = None
    return Hours(zone, start, end, int(NUMBER.get(count.lower(), 0) or count) if count else None)


def minutes(hour: str, minute: str | None, half: str | None) -> int | None:
    h, m = int(hour), int(minute or 0)
    if half:
        h = h % 12 + (12 if half.lower().startswith("p") else 0)
    return h * 60 + m if h < 24 and m < 60 else None


LANGUAGES = "German French Dutch Spanish Portuguese Italian Polish Swedish Norwegian Danish Finnish Arabic Hebrew Japanese Mandarin Korean Czech Turkish Thai Hindi".split()
LANGUAGE = {
    name: rx(
        rf"\b(?:fluen\w+|proficien\w+|native|business[- ]level|professional|excellent|good|strong|advanced|[bc][12])\b[^.;\n]{{0,45}}\b{name}\b"
        rf"|\b{name}\b(?: language)?[^.;\n]{{0,30}}\b(?:fluen\w+|proficien\w+|native|speak\w*|required|mandatory|skills|[bc][12])\b|\b{name}[- ]speaking\b"
    )
    for name in LANGUAGES
}
MENTIONS = {
    "degree": rx(
        r"\bbachelor|\bmaster(?:(?:'|’)s|s(?:'|’)?) (?:degree|or|in|/)|\bmaster(?:(?:'|’)?s)? degree\b|\b(?:university|college|computer science|technical|relevant|advanced) degree\b|\bdegree in\b|\bb\.?(?:sc|tech)\b|\bb\.e\."
    ),
    "equity": rx(
        r"\bstock options?\b|\brsus?\b|\besop\b|\bequity (?:package|grant|options?|compensation|stake|participation|plan|program)|\b(?:and|\+|plus|&|,|meaningful|competitive|generous) equity\b(?!,? (?:and |& )?(?:inclusion|belonging))"
    ),
    "paid_leave": rx(
        r"paid (?:time off|leave|vacation|holidays?|days off)|\bpto\b|\b\d\d\+? (?:\w+ )?days(?:(?:'|’))? (?:of )?(?:\w+ )?(?:leave|holidays?|vacation)|unlimited (?:pto|vacation|leave|holiday)"
    ),
    "travel": rx(
        r"\b(?:willing\w*|able|ability|require\w*|occasional\w*|up to \d+%|\d+% )[^.;\n]{0,30}\btravel\b|\btravel (?:is |may be )?(?:required|requirements?|up to|to (?:client|customer|the office))"
    ),
    "on_call": rx(r"\bon[- ]call\b"),
}

CURRENCY = {
    "$": "USD",
    "US$": "USD",
    "C$": "CAD",
    "CA$": "CAD",
    "A$": "AUD",
    "S$": "SGD",
    "€": "EUR",
    "£": "GBP",
    "₹": "INR",
}
SIGN = r"(US\$|CA\$|C\$|A\$|S\$|[$€£₹]|\b(?:USD|EUR|GBP|INR|AED|CAD|AUD|SGD|PLN|SEK|CHF)\b)"
AMOUNT = r"(\d{1,3}(?:[,. ]\d{3})+|\d{4,7}|\d{2,3}(?:\.\d)?(?=\s?k))(?:\.\d\d)?\s?(k?)"
PAY = rx(
    rf"{SIGN}\s?{AMOUNT}\s*(?:{SIGN})?\s*(?:per year|annually|/ ?year)?\s*(?:-|–|—|to|and)\s*(?:{SIGN})?\s?{AMOUNT}(?:\s?\(?(USD|EUR|GBP|INR|AED|CAD|AUD|SGD|PLN|SEK|CHF)\b\)?)?(?!\d)"
)
PAY_WORDS = rx(
    r"salar|compensation|\bpay\b|base|range|\bote\b|remuneration|package|annual|gross|per (?:year|month|hour)|gehalt|\blön\b"
)
NOT_PAY = rx(r"\brevenue|funding|customers|raised|budget of|deals?\b|million|billion|bonus of")
PERIOD = [
    ("hour", rx(r"\bper hour|hourly|/ ?h(?:ou)?r\b")),
    ("day", rx(r"per day|daily rate|/ ?day\b")),
    ("month", rx(r"per month|monthly|/ ?month\b")),
]


@dataclass(frozen=True)
class Pay:
    low: int
    high: int
    currency: str
    period: str


def read_pay(description: str) -> Pay | None:
    """A salary range written in the text. Different ranges for different places are left alone."""
    found: set[Pay] = set()
    for sentence in sentences(tidy(description)):
        for m in PAY.finditer(sentence):
            first, a, ka, _, second, b, kb, code = m.groups()
            near = sentence[max(0, m.start() - 120) : m.end() + 80]
            alone = m.group() == sentence.strip(" .*•")
            if not (alone or PAY_WORDS.search(near)) or NOT_PAY.search(near):
                continue
            low, high = amount(a, ka or kb), amount(b, kb or ka)
            currency = (code or CURRENCY.get(first.upper(), first.upper())).upper()
            if (
                second
                and not code
                and CURRENCY.get(second.upper(), second.upper()) != CURRENCY.get(first.upper(), first.upper())
            ):
                continue
            period = next((name for name, words in PERIOD if words.search(near)), "year")
            if low < high <= low * 4 and (period != "year" or low >= 10_000):
                found.add(Pay(low, high, currency, period))
    return found.pop() if len(found) == 1 else None


def amount(text: str, thousands: str) -> int:
    if thousands:
        return round(float(text.replace(",", ".")) * 1000) if re.fullmatch(r"\d{2,3}(?:[.,]\d)?", text) else 0
    return int(re.sub(r"\D", "", text))


@dataclass(frozen=True)
class Facts:
    must_skills: list[str] = field(default_factory=list)
    nice_skills: list[str] = field(default_factory=list)
    years: int | None = None
    years_evidence: str = ""
    visa: str = UNSTATED
    visa_evidence: str = ""
    relocation: str = UNSTATED
    relocation_evidence: str = ""
    languages: list[str] = field(default_factory=list)
    mentions: list[str] = field(default_factory=list)


def read_facts(description: str) -> Facts:
    description = tidy(description)
    must, nice = split_skills(description)
    years, years_evidence = years_needed(description)
    visa, visa_evidence = offer(description, VISA_HINT, VISA_NO, VISA_YES, VISA_OTHER)
    move, move_evidence = offer(description, MOVE_HINT, MOVE_NO, MOVE_YES, MOVE_OTHER)
    asked = [s for s in sentences(description) if not NICE_SENTENCE.search(s)]
    return Facts(
        must,
        nice,
        years,
        years_evidence,
        visa,
        visa_evidence,
        move,
        move_evidence,
        [name for name, pattern in LANGUAGE.items() if any(pattern.search(s) for s in asked)],
        [name for name, pattern in MENTIONS.items() if pattern.search(description)],
    )
