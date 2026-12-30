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
        ("Junior Data Engineer", "data_engineer", "junior"),
        ("Staff Data Engineer, Data and AI, Customer Data Platform", "ai_data", "staff"),
        ("Data Engineer Intern", "data_engineer", "junior"),
        ("Data Engineer NCG", "data_engineer", "junior"),
        ("Director of Product Data Engineering", "data_engineer", "manager"),
        ("Senior Associate, Data Engineer", "data_engineer", "senior"),
        ("Engineering Manager - Data Platform", "data_platform", "manager"),
        ("Director of Data Engineering", "data_engineer", "manager"),
        ("Head of Data Architecture", "data_architect", "manager"),
        ("Senior Manager, Analytics Engineering", "analytics_engineer", "manager"),
        ("VP, Data Engineering", "data_engineer", "manager"),
        ("Ingénieur Data H/F", "data_engineer", "unstated"),
        ("Ingeniero de Datos Sénior", "data_engineer", "senior"),
        ("Engenheiro(a) de Dados Sênior", "data_engineer", "senior"),
        ("Dateningenieur (m/w/d)", "data_engineer", "unstated"),
        ("Dataarkitekt", "data_architect", "architect"),
        ("Data Engineer, Vice President", "data_engineer", "unstated"),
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
        "Associate Vice President (AVP): Product, Data Platforms",
        "Senior Solutions Architect - Data Labs",
        "Mechanical Data Engineer (Mechanical + Data Engineering Required)",
        "Principal Civil Engineer - Data Center Engineering",
        "Data Entry Specialist",
        "Senior Data Analyst",
        "Senior Data Scientist",
        "Product Manager, Data Platform",
        "Technical Program Manager, Data Engineering",
        "Data Center Engineering Manager",
        "Director of Data Science",
        "Sr. Manager - Data & AI Support Engineering",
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
