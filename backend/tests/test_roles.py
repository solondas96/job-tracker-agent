import pytest

from app.matching.roles import match_role


@pytest.mark.parametrize(
    ("title", "role", "level"),
    [
        ("Senior Data Engineer", "data_engineer", "senior"),
        ("Sr. Data Engineer (Remote)", "data_engineer", "senior"),
        ("Lead Data Engineer", "data_engineer", "lead"),
        ("Data Engineering Lead - Data Quality Systems", "data_engineer", "lead"),
        ("Data Engineer", "data_engineer", "unstated"),
        ("Senior Data & Analytics Engineer", "data_engineer", "senior"),
        ("Senior Data Engineer, Databricks", "data_engineer", "senior"),
        ("Senior DBT/Snowflake Developer", "data_engineer", "senior"),
        ("Senior Data Architect (Snowflake)", "data_architect", "senior"),
        ("Data Architect", "data_architect", "architect"),
        ("Data Solutions Architect", "data_architect", "architect"),
        ("Azure Data Architect", "data_architect", "architect"),
        ("Data Engineering Architect", "data_architect", "architect"),
        ("Staff Data Platform Engineer", "data_platform", "staff"),
        ("Senior Software Engineer - Data Platform", "data_platform", "senior"),
        ("Senior Data Infrastructure Engineer", "data_platform", "senior"),
        ("Senior AI & Data Engineer", "ai_data", "senior"),
        ("Data & AI Engineer", "ai_data", "unstated"),
        ("Lead Data and AI Engineer", "ai_data", "lead"),
        ("Senior AI/ML Data Engineer", "ai_data", "senior"),
        ("Senior Analytics Engineer", "analytics_engineer", "senior"),
        ("Principal Data Engineer", "data_engineer", "principal"),
    ],
)
def test_wanted_titles(title, role, level):
    match = match_role(title)
    assert match is not None, title
    assert (match.role, match.level) == (role, level)


@pytest.mark.parametrize(
    "title",
    [
        "Principal Electrical Engineer (Data Center)",
        "Senior Data Center Engineer",
        "Mechanical Data Engineer (Mechanical + Data Engineering Required)",
        "Principal Civil Engineer - Data Center Engineering",
        "Data Entry Specialist",
        "Senior Data Analyst",
        "Senior Data Scientist",
        "Junior Data Engineer",
        "Associate Data Engineer",
        "Data Engineer Intern",
        "Product Manager, Data Platform",
        "Engineering Manager - Data Platform",
        "Director of Data Engineering",
        "Data Privacy Security Engineer",
        "Senior Backend Engineer",
        "Sales Engineer, Data Platform",
        "Spontaneous Application - Data Engineer",
        "Senior Database Administrator",
        "Test Data Engineer - Software & QA",
        "Analytics Engineering Advocate - Europe",
        "Specialist Solutions Architect, Data",
    ],
)
def test_unwanted_titles(title):
    assert match_role(title) is None
