"""Decide from the job title whether a job is data engineering, which kind, and at what level."""

import re
from dataclasses import dataclass


def rx(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.IGNORECASE)


# Titles that share words with data engineering but are different work.
EXCLUDED = rx(
    r"\bdata[- ]?cent(er|re)s?\b|\bdata entry\b|\bmechanical\b|\bcivil\b|\belectrical\b|\bannotat|\btrainer\b"
    r"|\b(product|program(me)?|project|account|delivery|people|general|partner|marketing|community|success) manager\b"
    r"|\bsales\b|\bpre-?sales\b|\brecruiter\b|\bsolutions? engineer\b|\bsupport engineer(ing)?\b|\bcustomer (success|support|service|experience|solutions?|engineer)\b"
    r"|\b(director|head|president|[as]?vp)\b\W+(of )?product\b(?!\s+(data|engineering|analytics))"
    r"|\btalent (pool|community)\b|\bspontaneous\b|\bfuture opportunit"
    r"|\badvocate\b|\bevangelist\b|\bspecialist solutions? architect\b|\bdata migration\b|\bmaster data\b|\btest data\b"
)

DATA = r"(?:big data|data)"
ENG = r"(?:engineers?|engineering|developers?|specialists?|consultants?|leads?)"

FAMILIES: list[tuple[str, re.Pattern[str]]] = [
    (
        "ai_data",
        rx(
            r"\b(data|analytics)\s*(and|&|/|\+|,)\s*(ai|ml|machine learning|artificial intelligence)\s+"
            r"(platform\s+|solutions?\s+)?(engineer|architect|developer)"
            r"|\b(ai|ml|machine learning|genai|llm|agentic)\s*(and|&|/|\+|,)?\s*(ops\s+)?data\s+"
            r"(platform\s+)?(engineer|architect|developer)"
            r"|\bdata engineer\w*\b.*\b(ai|ml|genai|llm|machine learning|agentic)\b"
        ),
    ),
    (
        "data_architect",
        rx(
            r"\bdata\b[\w\s&/,-]{0,30}\barchitect(ure)?\b|\barchitect\b[\s,:–-]+(big )?data\b(?! labs?\b)"
            r"|\b(databricks|snowflake|lakehouse) architect\b"
            r"|\bdaten?architekt|\bdataarkitekt|\barchitecte (big )?data\b|\barquitect[oa] de d(atos|ados)\b"
        ),
    ),
    (
        "data_platform",
        rx(
            rf"\b(data|analytics|lakehouse|databricks|snowflake)\s+(platforms?|infrastructure|infra)\b"
            rf"[\w\s&/,-]{{0,20}}\b{ENG}\b"
            rf"|\b(engineer|developer)\b.{{0,30}}\bdata (platforms?|infrastructure|infra)\b"
            r"|\bdataops\b.*\bengineer|\bdata reliability engineer"
        ),
    ),
    (
        "data_engineer",
        rx(
            rf"\b{DATA}\s*(software\s+|pipeline\s+|warehouse\s+|warehousing\s+|integration\s+|lake\s+)?"
            r"(engineer|engineers|engineering|developer)\b"
            r"|\bdata\s*(&|and)\s*analytics engineer"
            # The same job title in German, Dutch, French, Spanish, Portuguese, Swedish, Italian and Polish
            r"|\bdaten(ingenieur|engineer)|\bdata[- ]?(ingenieur|ing[eé]nieur|ingenj[oö]r)|\bing[eé]nieure?(\W+\w+)? (data|donn[eé]es)\b"
            r"|\bingenier[oa](\W+a\W?)? de datos\b|\bengenheir[oa](\W+a\W?)? de dados\b|\bingegnere dei dati\b|\bin[zż]ynier danych\b"
            r"|\betl\b.{0,12}\b(engineer|developer)\b"
            r"|\bsoftware (development )?engineer\w*\b.{0,30}[\s,(–-]data( engineering)?\s*\)?$"
            r"|\b(databricks|snowflake|spark|pyspark|hadoop|dbt|kafka|airflow)\b.{0,20}\b(engineer|developer)\b"
        ),
    ),
    ("analytics_engineer", rx(r"\banalytics engineer(ing)?\b")),
]

# In banks "Data Engineer, Vice President" is a grade, not a manager.
MANAGER = rx(r"\bmanager\b|\bdirector\b|\bhead\b|\bchief\b|^(?!.*\bengineer\b).*\b(vice president|vp)\b")
# What a manager must manage to count.
MANAGED: list[tuple[str, re.Pattern[str]]] = [
    ("data_platform", rx(r"\b(data|analytics) (platforms?|infrastructure|infra)\b")),
    ("data_architect", rx(r"\bdata\b[\w\s&/,-]{0,20}\barchitect(ure|s)?\b")),
    ("analytics_engineer", rx(r"\banalytics engineer(ing)?\b")),
    ("data_engineer", rx(r"\bdata\b[\w\s&/,-]{0,15}\bengineer(ing|s)?\b")),
]
JUNIOR = rx(
    r"\bj[uú]nior\b|\bintern(ship)?\b|\bjunior\b|\bjr\b|\bassociate\b|\bgraduate\b|\bentry[- ]level\b|\btrainee\b|\bco-?op\b"
    r"|\bnew (college )?grad\b|\bncg\b|\bapprentice|\bworking student\b|\bwerkstudent"
)

LEVELS: list[tuple[str, re.Pattern[str]]] = [
    ("principal", rx(r"\bprincipal\b|\bdistinguished\b|\bfellow\b")),
    ("staff", rx(r"\bstaff\b")),
    ("lead", rx(r"\blead\b|\bleader\b")),
    ("senior", rx(r"\bs[eéê]nior\b|\bsr\b|\bsnr\b|\bexpert\b|\b(iii|iv)\b")),
]


@dataclass(frozen=True)
class RoleMatch:
    role: str
    level: str


def match_role(title: str) -> RoleMatch | None:
    if EXCLUDED.search(title):
        return None
    if MANAGER.search(title):
        managed = next((name for name, pattern in MANAGED if pattern.search(title)), None)
        return RoleMatch(managed, "manager") if managed else None
    role = next((name for name, pattern in FAMILIES if pattern.search(title)), None)
    if role is None:
        return None
    level = next((name for name, pattern in LEVELS if pattern.search(title)), None)
    if level is None and JUNIOR.search(title):
        level = "junior"
    if level is None:
        level = "architect" if role == "data_architect" else "unstated"
    return RoleMatch(role, level)
