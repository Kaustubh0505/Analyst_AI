"""Read-only, validated calculations for questions about a dataset."""

import pandas as pd

from agents.data_manipulator import apply_filter


def _column(df: pd.DataFrame, name: object) -> str:
    if not isinstance(name, str) or name not in df.columns:
        raise ValueError("The requested column is not in this dataset.")
    return name


def _limit(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        return 10
    return min(20, max(1, value))


def _display(value: object) -> str:
    if pd.isna(value):
        return "missing"
    if isinstance(value, (int, float)):
        return f"{value:,.4g}"
    return str(value)


def execute_analysis_plan(df: pd.DataFrame, plan: dict) -> str:
    """Execute only approved, read-only operations on the current DataFrame."""
    if not isinstance(plan, dict):
        raise ValueError("Invalid analysis plan.")
    filters = plan.get("filters")
    data = apply_filter(df, filters) if filters else df
    operation = plan.get("operation")
    if operation == "count":
        return f"There are **{len(data):,} rows** matching that request."

    if operation == "distinct":
        column = _column(data, plan.get("column"))
        return f"**{column}** has **{data[column].nunique(dropna=True):,} distinct values** in {len(data):,} rows."

    if operation == "aggregate":
        column = _column(data, plan.get("column"))
        method = plan.get("aggregation")
        if method not in {"sum", "mean", "median", "min", "max"}:
            raise ValueError("Unsupported aggregation.")
        series = data[column]
        if not pd.api.types.is_numeric_dtype(series):
            raise ValueError("This calculation requires a numeric column.")
        if series.dropna().empty:
            return f"**{column}** has no values in the matching rows."
        result = getattr(series, method)()
        label = {"sum": "total", "mean": "average", "median": "median", "min": "minimum", "max": "maximum"}[method]
        return f"The **{label} {column}** is **{_display(result)}** across {len(data):,} matching rows."

    if operation == "value_counts":
        column = _column(data, plan.get("column"))
        counts = data[column].value_counts(dropna=False).head(_limit(plan.get("top_n")))
        if counts.empty:
            return "No rows match that request."
        parts = [f"{_display(key)}: **{int(value):,}**" for key, value in counts.items()]
        return f"Top values for **{column}**: " + "; ".join(parts) + "."

    if operation == "groupby":
        group_by = _column(data, plan.get("group_by"))
        method = plan.get("aggregation", "count")
        if method == "count":
            grouped = data.groupby(group_by, dropna=False).size()
            label = "rows"
        elif method in {"sum", "mean", "median", "min", "max"}:
            column = _column(data, plan.get("column"))
            if not pd.api.types.is_numeric_dtype(data[column]):
                raise ValueError("This grouping requires a numeric column.")
            grouped = getattr(data.groupby(group_by, dropna=False)[column], method)()
            label = f"{method} {column}"
        else:
            raise ValueError("Unsupported grouping method.")
        grouped = grouped.sort_values(ascending=False).head(_limit(plan.get("top_n")))
        if grouped.empty:
            return "No rows match that request."
        parts = [f"{_display(key)}: **{_display(value)}**" for key, value in grouped.items()]
        return f"Top groups by **{group_by}** ({label}): " + "; ".join(parts) + "."

    if operation == "correlation":
        first = _column(data, plan.get("column"))
        second = _column(data, plan.get("second_column"))
        if not all(pd.api.types.is_numeric_dtype(data[name]) for name in (first, second)):
            raise ValueError("Correlation requires two numeric columns.")
        value = data[first].corr(data[second])
        if pd.isna(value):
            return "There is not enough variation to calculate that correlation."
        return f"The Pearson correlation between **{first}** and **{second}** is **{value:.3f}**."

    raise ValueError("Unsupported analysis operation.")
