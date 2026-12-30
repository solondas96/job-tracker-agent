"""The UK government's register of employers that may sponsor work visas. A free file under the Open Government Licence."""

import csv
import io
import logging
import re

import httpx

from app.collector.http import FeedError, get_json, request
from app.matching.text import normalise_company

log = logging.getLogger(__name__)
PAGE = "https://www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers"
# The register had about 140,000 rows in 2026. Far fewer means the file changed.
ENOUGH = 20_000


def read_sponsors(client: httpx.Client | None) -> set[str] | None:
    """Names in the form that companies are compared by, or nothing when the register could not be read."""
    if client is None:
        return None
    try:
        files = get_json(client, PAGE)["details"]["attachments"]
        url = next(f["url"] for f in files if f["url"].endswith(".csv"))
        answer = request(client, url)
        if answer.status_code != 200:
            raise FeedError(f"HTTP {answer.status_code}")
        names = names_in(answer.content.decode("utf-8-sig", "replace"))
        if len(names) < ENOUGH:
            raise ValueError(f"only {len(names)} names")
        return names
    except (FeedError, KeyError, TypeError, ValueError, StopIteration, csv.Error) as error:
        log.warning("The UK sponsor register could not be read, so the last known answers are kept: %r", error)
        return None


def names_in(text: str) -> set[str]:
    names = set()
    for row in csv.DictReader(io.StringIO(text)):
        if row["Route"].strip() == "Skilled Worker":
            for name in re.split(r"\b(?:t/a|trading as)\b", row["Organisation Name"], flags=re.I):
                names.add(key_of(name))
    return names - {""}


def key_of(name: str) -> str:
    """ "Acme (UK) Limited" on the register is the employer "Acme"."""
    return normalise_company(
        re.sub(r"\(?\b(?:UK|U\.K\.|United Kingdom)\b\)?\s*(?=$|ltd|limited|plc)", "", name, flags=re.I)
    )
