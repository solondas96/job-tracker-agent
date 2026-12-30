ROLE_POINTS = {
    "data_engineer": 30,
    "data_architect": 30,
    "data_platform": 30,
    "ai_data": 30,
    "analytics_engineer": 12,
}
LEVEL_POINTS = {
    "senior": 30,
    "lead": 30,
    "staff": 28,
    "principal": 28,
    "architect": 28,
    "manager": 10,
    "unstated": 8,
    "junior": 0,
}
WORKPLACE_POINTS = {"remote": 8, "hybrid": 2, "onsite": 0, "unstated": 0}

# US dollars for one unit. Used only when today's rates cannot be read, see app/collector/rates.py.
USD_RATES = {
    "USD": 1.0,
    "EUR": 1.1,
    "GBP": 1.3,
    "CAD": 0.72,
    "AUD": 0.66,
    "INR": 0.0115,
    "AED": 0.272,
    "SGD": 0.76,
    "CHF": 1.2,
    "PLN": 0.26,
    "BRL": 0.18,
    "MXN": 0.054,
    "SEK": 0.1,
    "NOK": 0.095,
    "DKK": 0.15,
    "NZD": 0.6,
    "PHP": 0.017,
    "JPY": 0.0066,
}
PER_YEAR = {
    "year": 1,
    "annual": 1,
    "yearly": 1,
    "month": 12,
    "monthly": 12,
    "week": 52,
    "weekly": 52,
    "fortnightly": 26,
    "day": 230,
    "daily": 230,
    "hour": 1920,
    "hourly": 1920,
}


def salary_usd_year(
    low: int | None, high: int | None, currency: str | None, period: str | None, rates: dict[str, float]
) -> int | None:
    """`rates` are units of each currency for one US dollar."""
    amount = high or low
    rate = rates.get((currency or "").upper())
    if not amount or not rate:
        return None
    value = round(amount / rate * PER_YEAR.get((period or "year").lower(), 1))
    # Mislabelled periods give absurd numbers. No figure is better than a wrong one.
    return value if 3_000 <= value <= 2_000_000 else None


def score(*, role: str, level: str, workplace: str, has_salary: bool, from_employer: bool) -> int:
    points = ROLE_POINTS[role] + LEVEL_POINTS[level] + WORKPLACE_POINTS[workplace]
    return points + (5 if has_salary else 0) + (5 if from_employer else 0)
