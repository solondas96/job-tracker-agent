"""Work out where a job is done (remote, hybrid, on site) and what kind of job it is (full-time, contract).

The employer's own field is trusted first. The posting text fills the gaps. When neither says, the
answer is "unstated", never a guess.
"""

import re

REMOTE = "remote"
HYBRID = "hybrid"
ONSITE = "onsite"
UNSTATED = "unstated"

REMOTE_WORD = re.compile(r"\b(remote|home[- ]?based|work from home|wfh|anywhere|worldwide)\b", re.I)
HYBRID_WORD = re.compile(r"\bhybrid\b", re.I)
ONSITE_WORD = re.compile(r"\b(on[- ]?site|in[- ]office|office[- ]based|in[- ]person)\b", re.I)

ROLE = r"\b(?:this|the|our) (?:[\w-]+ ){0,3}?(?:role|position|job|opportunity)\b[^.;\n]{0,30}?\b(?:is|as|be|requires?|offers?)\b[^.;\n]{0,25}?"
FULL_WEEK = re.compile(
    r"\b(5|five)\+?\s*(days?|x)\b[^.;\n]{0,25}\b(in|at|from|on)[- ]?(the |our |your |an )?[\w ]{0,15}?(office|site|on-?site|person)\b"
    rf"|{ROLE}\b(on[- ]?site|in[- ]office|in[- ]person|office[- ]based)\b"
    r"|\bnot (a |eligible for )?remote\b(?![- ]only)|\bremote (work )?is not\b|#LI-on-?site\b",
    re.I,
)
SOME_DAYS = re.compile(
    r"\b(\d|one|two|three|four)\+?\s*(-\s*\d\s*)?(days?|x)\b(?![^.;\n]{0,20}\b(month|quarter|year)\b)[^.;\n]{0,35}\b(in|at|from|on)[- ]?(the |our |your |an )?"
    r"[\w ]{0,15}?(office|site|on-?site|person)\b"
    r"|\b(office|on-?site)\b[^.;\n]{0,25}?\b(\d|one|two|three|four)\+?\s*(-\s*\d\s*)?(days?|x) (a|per|each) week\b"
    rf"|{ROLE}\bhybrid\b|\bthis is an? (?:[\w-]+,? ){{0,3}}?hybrid\b|\bhybrid (role|position)\b",
    re.I,
)
# These often describe the company, not the job, so a clear word on remote work wins over them.
HYBRID_COMPANY = re.compile(
    r"\bhybrid (setup|work\w*|schedule|model|policy|arrangement|environment)\b|#LI-hybrid\b", re.I
)
REMOTE_TEXT = re.compile(
    rf"{ROLE}(?<!not )\b(fully |100% )?remote\b|\b(fully|100%|completely)[- ]remote\b|\bremote (role|position|job)\b|\bor (work )?remotely\b|#LI-remote\b",
    re.I,
)


def named_workplace(value: str | None) -> str:
    """Read a site's own field, such as "On-site" or "OnSite"."""
    text = re.sub(r"[^a-z]", "", (value or "").lower())
    if "hybrid" in text:
        return HYBRID
    if "onsite" in text or "inoffice" in text or "inperson" in text:
        return ONSITE
    return REMOTE if "remote" in text else UNSTATED


def workplace_from_place(text: str) -> str:
    """Read a location or a title, such as "Remote - India" or "Pune (Hybrid)"."""
    for word, found in ((REMOTE_WORD, REMOTE), (HYBRID_WORD, HYBRID), (ONSITE_WORD, ONSITE)):
        if word.search(text):
            return found
    return UNSTATED


def decide_workplace(stated: str, description: str) -> str:
    if stated in (HYBRID, ONSITE):
        return stated
    says_remote = REMOTE_TEXT.search(description)
    if stated == REMOTE and says_remote:
        return REMOTE
    # Office days in the text also correct a job that a site calls remote.
    if FULL_WEEK.search(description):
        return ONSITE
    if SOME_DAYS.search(description):
        return HYBRID
    if stated == REMOTE or says_remote:
        return REMOTE
    return HYBRID if HYBRID_COMPANY.search(description) else UNSTATED


KINDS = [
    ("internship", re.compile(r"\bintern(ship)?s?\b|\bapprentice\w*|\bworking student\b|\bwerkstudent", re.I)),
    ("part_time", re.compile(r"\bpart[- _]?time\b|\bteilzeit\b|\bdeltid\b", re.I)),
    (
        "contract",
        re.compile(r"\bcontract(or)?\b|\bfreelanc\w*|\btemporary\b|\btemp\b|\bfixed[- _]?term\b|\bb2b\b", re.I),
    ),
    (
        "full_time",
        re.compile(
            r"\bfull[- _]?time\b|\bpermanent\b|\bregular\b|\bemployee\b|\bvollzeit\b|\bheltid\b|\bfestanstellung\b",
            re.I,
        ),
    ),
]
KIND = r"(full[- ]?time|part[- ]?time|contract(?:or)?|freelance|temporary|fixed[- ]term|permanent|internship)"
KIND_TEXT = re.compile(
    rf"\b(?:employment|job|contract|position|engagement|work) type\W{{1,5}}{KIND}\b"
    rf"|\bthis is an? (?:[\w-]+,? ){{0,3}}?{KIND}\b"
    r"|\b(full[- ]time|part[- ]time|contract|permanent|freelance)[, ]+(?:\w+ )?(?:position|role|employee|employment|opportunity|job)\b"
    r"|\b(?:\d+|three|six|nine|twelve)[- ]?\+?[- ]?months? (contract|fixed[- ]term)\b",
    re.I,
)


def named_employment(value: str | None) -> str:
    # "FullTime" and "fulltime_permanent" need their words separated first.
    text = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", value or "").replace("_", " ")
    return next((kind for kind, pattern in KINDS if pattern.search(text)), UNSTATED)


def decide_employment(stated: str, title: str, description: str) -> str:
    if stated != UNSTATED:
        return stated
    in_title = named_employment(title)
    if in_title != UNSTATED:
        return in_title
    match = KIND_TEXT.search(description)
    return named_employment(next(g for g in match.groups() if g)) if match else UNSTATED
