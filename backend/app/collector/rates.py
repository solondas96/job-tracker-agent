"""Today's exchange rates from Frankfurter, which collects those of central banks. No key is needed."""

import logging

import httpx

from app.collector.http import FeedError, get_json
from app.matching.ranking import USD_RATES

log = logging.getLogger(__name__)
URL = "https://api.frankfurter.dev/v2/rates"
BUILT_IN = {code: 1 / value for code, value in USD_RATES.items()}


def read_rates(client: httpx.Client | None, previous: dict[str, float]) -> dict[str, float]:
    """Units of each currency for one US dollar. A rate that is missing or absurd keeps its last good value."""
    rates = {**BUILT_IN, **previous}
    if client is None:
        return rates
    try:
        rows = get_json(client, URL, params={"base": "USD", "quotes": ",".join(c for c in BUILT_IN if c != "USD")})
        for row in rows:
            code, value = row["quote"], float(row["rate"])
            if code in BUILT_IN and BUILT_IN[code] / 3 < value < BUILT_IN[code] * 3:
                rates[code] = value
    except (FeedError, KeyError, TypeError, ValueError) as error:
        log.warning("Exchange rates could not be read, so the last known ones are used: %s", error)
    return rates
