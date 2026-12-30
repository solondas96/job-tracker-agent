"""Skills named in a posting: tools and ways of working, so jobs can be searched by tool without republishing the employer's text.

The screens look for the same skills in a CV: `python -m app.matching.skills ../frontend/src/data/skills.json` hands them this list."""

import json
import re
import sys
from pathlib import Path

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
    "AI agents": r"ai agents?|agentic(?: ai| workflows?| systems?)?|langgraph|langchain",
    "Data modelling": r"data model(?:l?ing|s)?|dimensional model(?:l?ing|s)?|star schemas?|kimball|datenmodellierung|datamodellering",
    "Data governance": r"data (?:governance|lineage|catalog(?:ue|ing)?)|unity catalog|purview|collibra",
    "Data quality": r"data (?:quality|observability|contracts?)|great expectations|monte carlo|soda",
    "Lakehouse": r"lake ?house|medallion",
    "Data vault": r"data vault",
    "Data mesh": r"data mesh",
    "ETL": r"e[tl]{2}s?|reverse etl|etl/elt",
    "Streaming": r"(?:real[- ]?time|streaming) (?:data|pipelines?|processing|analytics|ingestion|systems?|platforms?|architectures?)|(?:data|event) streaming|stream[- ]processing|spark streaming|structured streaming",
    "CI/CD": r"ci ?[/&-] ?cd|continuous (?:integration|delivery|deployment)|jenkins|github actions",
    "Git": r"git(?:hub|lab)?",
    "Linux": r"linux",
    "NoSQL": r"nosql|cassandra|dynamodb",
    "MySQL": r"mysql",
    "SQL Server": r"(?:ms |microsoft )?sql server|ssis|t-sql",
    "Oracle": r"oracle|pl/sql",
    "Hive": r"hive",
    "AWS Glue": r"(?:aws )?glue",
    "Athena": r"athena",
    "EMR": r"emr",
    "Kinesis": r"kinesis",
    "Azure Data Factory": r"(?:azure )?data factory|adf",
    "Dataflow": r"(?:google )?dataflow",
    "Pub/Sub": r"pub ?/ ?sub",
    "Prefect": r"prefect",
    "MLflow": r"mlflow",
}
PATTERNS = {name: re.compile(rf"(?<![\w-])(?:{pattern})(?!\w)", re.I) for name, pattern in SKILLS.items()}


def find_skills(text: str) -> list[str]:
    return [name for name, pattern in PATTERNS.items() if pattern.search(text)]


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(SKILLS, indent=2) + "\n")
