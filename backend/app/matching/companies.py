"""What a posting says about the company itself: a short introduction, its size and its funding.

Only the employer's own sentences are used. What is not stated stays empty.
"""

import re

from app.matching.facts import BULLET, rx, tidy
from app.matching.text import sentences, shorten

ABOUT_LIMIT = 320
LONGEST_HEADING = 70
ABOUT_HEADING = rx(
    r"^(?:about (?:us|(?:the|our) (?:company|organi[sz]ation|business|firm))|who we are|our (?:company|story|mission)|(?:the )?company (?:description|overview|profile|introduction)"
    r"|what we do|über uns|wer wir sind|om oss|introduction)\W*$"
)
# Sentences about the vacancy, the reader or the law, and slogans, do not say what a company does.
NOT_ABOUT = rx(
    r"\b(?:looking for|seeking|searching for|hiring|recruit\w*|join (?:us|our|the|a)|you(?:'|’)?(?:ll|re|ve|r)?|role|position|candidates?|applica\w+|apply|vacanc\w+|opportunity|opening"
    r"|equal|employer|discriminat\w*|regardless|accommodation|disabilit\w+|benefits|salary|compensation|visa|sponsor\w*|remote(?:ly)?|hybrid|on-?site|this job|responsib\w+|report(?:s|ing)? to"
    r"|privacy|gdpr|cookies?|scam\w*|fraud\w*|recruiters?|agenc(?:y|ies)|wir suchen|söker|ansökn\w+|du|dig|din|tjänsten|rollen|bewerb\w*|at the (?:heart|core) of (?:everything|what))\b|https?:|www\.|@|\?$"
)
# True of any company, or about one team in it.
EMPTY = rx(
    r"\bdata(?: \w+)? teams?\b|\bplatform team\b|\bteam at\b|\bdata is\b|\b(?:metrics?|data)[- ]driven company\b|\bbelieves? (?:that|in)\b|^welcome to\b|\bpeople matter\b|\bhere to\b"
    r"|\binside \w+|\bambition\b|\bserve and connect\b|\bcommitted to (?:creating|innovation)\b|\bproud to\b|\bdata organi[sz]ation\b|\bawards\b|\bour ability to\b|\bworkflow:|\bengineering team\b|\bsafe and reliable\b|\bour (?:[\w-]+,? (?:and )?){0,4}(?:culture|teams?|engineers|people|ideas|values|principles)\b"
    r"|\b(?:these|this|all of it|built different|we love|team-oriented|starting today|great teams|stakeholders|take pride|is headquartered)\b"
)
SAYS = (
    r"(?:is|are|was|provides?|builds?|helps?|makes?|offers?|develops?|operates?|enables?|powers?|creates?|delivers?|serves?|connects?|runs?|designs?|brings?|gives?|combines?|specializ\w+|specialis\w+"
    r"|empowers?|supports?|works?|leads?|transforms?|exists?|partners?|ist|sind|bietet|entwickel\w+|är|erbjuder|utvecklar)"
)
WE_SAY = rx(
    rf"^(?:we(?:'|’)re (?:an?|the|on a mission|building|making|helping)\b|(?:we|wir|vi|our (?:company|platform|products?|software|technology)) (?:\w+ly )?{SAYS}\b)"
)
OURS = rx(rf"\b(?:we (?:built|turn|{SAYS})|our (?:platform|products?|software|customers))\b")
# These write about their clients as often as about themselves.
HIRES_FOR_OTHERS = rx(r"recruit|rekryter|bemanning|staffing|interim|personalvermittlung|headhunt")

NUMBER = r"\d{1,3}(?:[,. ]\d{3})+|\d{2,6}"
SIZE = rx(
    rf"(?<![\d$€£.,])({NUMBER})(k)?\s*(\+)?\s*(?:(?:-|–|to)\s*(?:{NUMBER})\s*)?(?:(?:\w+(?:-\w+)?|full[- ]time) ){{0,2}}(?:employees|team members|colleagues|teammates|staff|co-?workers|mitarbeite\w+|medarbetare|anställda)\b"
    rf"|\b(?:team|workforce|company|staff) of (?:(?:over|about|around|more than|nearly|approximately|~) ?)?({NUMBER})(k)?\b(?!\s*(?:years|%))"
)
NOT_SIZE = rx(
    r"\b(?:clients?|customers?|serving|companies with|organi[sz]ations with|businesses with|employers? with|plans? for|fewer than|less than|per|department|each|groups? of|cent(?:er|re)s? in|zentrum|office in)\b"
)
FUNDING = rx(
    r"\bseries [a-h]\b(?!\w)|\braised (?:over |more than |about |a total of |nearly )?(?:US)?[$€£]\s?\d|[$€£]\s?\d[\d.,]*\s?(?:m|mn|million|b|bn|billion)\b[^.;\n]{0,30}\b(?:in funding|funding|raised|investment|valuation)"
    r"|\b(?:nasdaq|nyse|lse|asx|tsx|euronext|xetra|nse|bse)\s?:\s?[a-z]|\bpublicly[- ](?:traded|listed)|\bbacked by\b[^.;]*\b(?:investors?|capital|ventures?|holdings?|group|combinator|a16z)\b|\bbootstrapped\b|\b(?:pre-)?seed[- ](?:stage|funded|round)"
)
NOT_FUNDING = rx(
    r"\b(?:experience|you|clients?|customers?|portfolio|ideally|series [a-h] (?:companies|startups?)|startups? (?:from|at)|backed by (?:data|evidence|research|science))\b"
)


def intro(company: str, description: str) -> str:
    """The first sentences that say what the company does, from its own section or else from the opening lines."""
    lines = [BULLET.sub("", x).strip() for x in tidy(description).splitlines()]
    name = name_pattern(company)
    starts = [
        i + 1
        for i, line in enumerate(lines)
        if len(line) <= LONGEST_HEADING
        and (ABOUT_HEADING.search(line) or re.fullmatch(rf"(?:about|über|om) {name}\W*", line, re.I))
    ]
    for start in starts:
        if found := opening(lines[start : start + 4], company, trusted=True):
            return found
    return opening(lines[:10], company, trusted=False)


def name_pattern(company: str) -> str:
    """The company as its own texts write it, which is often without "Inc" or "GmbH"."""
    words = re.sub(
        r"[,.]|\b(?:inc|llc|ltd|limited|gmbh|corp|corporation|plc|ag|ab|bv|pvt|private)\b", " ", company, flags=re.I
    ).split()
    return r"\W+".join(map(re.escape, words)) or re.escape(company)


def opening(lines: list[str], company: str, trusted: bool) -> str:
    name = name_pattern(company)
    ours = r"(?:we|our (?:mission|purpose|goal|platform|products?))"
    # Outside an "About us" section, "we" is often one team, so only its plainest sentences count there.
    patterns = [
        rf"^(?:at|bei|hos) {name}\W+{ours}\b",
        rf"^(?:the )?{name}\b[^.]{{0,60}}?\b{SAYS}\b",
        r"^we(?:'|’)?(?: a)?re (?:an? (?!small|new|growing|diverse|team)|the |on a mission\b)|^we (?:help|provide|offer|exist)\b|^(?:vi är|wir sind)\b",
    ]
    if trusted:
        patterns += [rf"^{name} \w+s\b", WE_SAY.pattern, OURS.pattern, rf"\b{name}\W+(?:\w+ ){{0,3}}{SAYS}\b"]
    describes = re.compile("|".join(patterns), re.I)
    kept: list[str] = []
    for line in lines:
        for sentence in sentences(line):
            good = len(sentence.split()) >= (3 if kept else 6) and not NOT_ABOUT.search(sentence)
            good = good and (bool(kept) or not EMPTY.search(sentence))
            if not kept and not (good and describes.search(sentence)):
                continue
            if not good or len(" ".join([*kept, sentence])) > ABOUT_LIMIT:
                return shorten(" ".join(kept or [sentence]), ABOUT_LIMIT)
            kept.append(sentence)
        if kept:
            break
    return " ".join(kept)


def size(company: str, description: str) -> str:
    """The sentence that states how many people work there."""
    return "" if HIRES_FOR_OTHERS.search(company) else stated(description, SIZE, NOT_SIZE)


def funding(company: str, description: str) -> str:
    return "" if HIRES_FOR_OTHERS.search(company) else stated(description, FUNDING, NOT_FUNDING)


def stated(description: str, wanted: re.Pattern[str], unwanted: re.Pattern[str]) -> str:
    for sentence in sentences(tidy(description)):
        if wanted.search(sentence) and not unwanted.search(sentence):
            return shorten(BULLET.sub("", sentence), 220)
    return ""
