"""Tools named in a posting, so jobs can be searched by tool without republishing the employer's text."""

import re

SKILLS = {
    "Python": r"python",
    "SQL": r"sql",
    "Scala": r"scala",
    "Java": r"java",
    "Spark": r"(?:py)?spark",
    "Databricks": r"databricks",
    "Snowflake": r"snowflake",
    "BigQuery": r"big ?query",
    "Redshift": r"redshift",
    "Synapse": r"synapse",
    "Microsoft Fabric": r"(?:microsoft|ms) fabric",
    "dbt": r"dbt",
    "Airflow": r"airflow",
    "Dagster": r"dagster",
    "Kafka": r"kafka",
    "Flink": r"flink",
    "Iceberg": r"iceberg",
    "Delta Lake": r"delta lake",
    "Hadoop": r"hadoop",
    "Trino": r"trino",
    "ClickHouse": r"clickhouse",
    "PostgreSQL": r"postgres(?:ql)?",
    "MongoDB": r"mongodb",
    "AWS": r"aws|amazon web services",
    "Azure": r"azure",
    "Google Cloud": r"gcp|google cloud",
    "Terraform": r"terraform",
    "Kubernetes": r"kubernetes|k8s",
    "Docker": r"docker",
    "Fivetran": r"fivetran",
    "Informatica": r"informatica",
    "Power BI": r"power ?bi",
    "Looker": r"looker",
    "Tableau": r"tableau",
    "LLMs": r"llms?|large language models?",
    "RAG": r"rag|retrieval[- ]augmented generation",
    "Vector databases": r"vector (?:databases?|stores?|db)",
    "MLOps": r"ml ?ops",
}
PATTERNS = {name: re.compile(rf"(?<![\w-])(?:{pattern})(?!\w)", re.I) for name, pattern in SKILLS.items()}


def find_skills(text: str) -> list[str]:
    return [name for name, pattern in PATTERNS.items() if pattern.search(text)]
