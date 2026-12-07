import json
import re

import numpy as np
import pandas as pd

from state.analyst_state import AnalystState
from utils.llm_client import invoke_llm


def generate_data_profile(df: pd.DataFrame) -> str:
    lines = [f"Shape: {len(df)} rows, {len(df.columns)} columns"]
    for col in df.columns:
        samples = df[col].dropna().astype(str).head(5).tolist()
        lines.append(f"{col}: type={df[col].dtype}, nulls={df[col].isna().sum()}, samples={samples}")
    return "\n".join(lines)


def _unique_column_names(columns) -> list[str]:
    names = []
    used = set()
    for index, column in enumerate(columns, start=1):
        base = re.sub(r"[^a-z0-9]+", "_", str(column).strip().lower()).strip("_") or f"column_{index}"
        name = base
        suffix = 2
        while name in used:
            name = f"{base}_{suffix}"
            suffix += 1
        used.add(name)
        names.append(name)
    return names


def _clean(df: pd.DataFrame, plan: dict | None = None) -> pd.DataFrame:
    """Apply only known pandas operations; model output is never executable code."""
    df = df.copy()
    df.columns = _unique_column_names(df.columns)
    if df.empty:
        return df.dropna(axis=1, how="all")

    for col in df.select_dtypes(include="object").columns:
        df[col] = df[col].map(lambda value: value.strip() if isinstance(value, str) else value)
        df[col] = df[col].replace(r"^\s*$", np.nan, regex=True)

    df = df.dropna(axis=1, how="all")
    df = df.drop_duplicates().copy()
    plan = plan if isinstance(plan, dict) else {}
    date_columns = plan.get("date_columns", [])
    numeric_columns = plan.get("numeric_columns", [])
    if not isinstance(date_columns, list):
        date_columns = []
    if not isinstance(numeric_columns, list):
        numeric_columns = []

    for col in df.select_dtypes(include="object").columns:
        if col in numeric_columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")
        elif col in date_columns or "date" in col or col.endswith("_at"):
            converted = pd.to_datetime(df[col], errors="coerce", format="mixed")
            if converted.notna().any():
                df[col] = converted

    for col in df.columns:
        if not df[col].isna().any():
            continue
        if pd.api.types.is_numeric_dtype(df[col]):
            value = df[col].median()
        elif pd.api.types.is_datetime64_any_dtype(df[col]):
            modes = df[col].mode()
            value = modes.iloc[0] if not modes.empty else pd.NaT
        else:
            modes = df[col].mode()
            value = modes.iloc[0] if not modes.empty else "Unknown"
        if pd.notna(value):
            df[col] = df[col].fillna(value)
    return df


def basic_cleaning_fallback(df: pd.DataFrame) -> pd.DataFrame:
    return _clean(df)


def data_cleaner(state: AnalystState) -> dict:
    df: pd.DataFrame = state["raw_data"]
    prompt = f"""Review this CSV profile and suggest types. Return only JSON with
"date_columns" and "numeric_columns" arrays of column names. Use the
snake_case form of each name. Do not return code. Only include columns that
clearly match the type.\n{generate_data_profile(df)}"""
    try:
        response = invoke_llm(prompt, agent_id=1)
        plan = json.loads(response)
        if not isinstance(plan, dict):
            raise ValueError("The cleaning plan must be a JSON object")
        cleaned = _clean(df, plan)
        report = "Standardized column names, removed duplicates, inferred selected types, and filled missing values."
    except Exception:
        cleaned = basic_cleaning_fallback(df)
        report = "Applied rule-based cleaning because a valid AI type plan was unavailable."
    return {"cleaned_data": cleaned, "cleaning_report": report}
