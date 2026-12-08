import pandas as pd

from memory.memory_store import append_memory
from state.analyst_state import AnalystState
from utils.json_response import parse_json_object
from utils.llm_client import invoke_llm


def apply_filter(df: pd.DataFrame, filters: list[dict]) -> pd.DataFrame:
    """Apply an AND of validated comparisons without evaluating expressions."""
    if not isinstance(filters, list) or not filters:
        raise ValueError("At least one filter is required.")
    mask = pd.Series(True, index=df.index)
    for item in filters:
        if not isinstance(item, dict):
            raise ValueError("Invalid filter.")
        column, operator, value = item.get("column"), item.get("operator"), item.get("value")
        if not isinstance(column, str) or column not in df.columns:
            raise ValueError("Unknown filter column.")
        series = df[column]
        if operator == "eq":
            comparison = series.eq(value)
        elif operator == "ne":
            comparison = series.ne(value)
        elif operator in {"gt", "gte", "lt", "lte"}:
            if pd.api.types.is_numeric_dtype(series):
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    raise ValueError("Numeric filter value required.")
            elif pd.api.types.is_datetime64_any_dtype(series):
                value = pd.Timestamp(value)
            else:
                raise ValueError("Ordering requires a numeric or date column.")
            comparison = getattr(series, {"gt": "gt", "gte": "ge", "lt": "lt", "lte": "le"}[operator])(value)
        elif operator == "in":
            if not isinstance(value, list) or not value:
                raise ValueError("The 'in' operator requires a nonempty list.")
            comparison = series.isin(value)
        elif operator == "contains":
            if not isinstance(value, str):
                raise ValueError("The 'contains' operator requires text.")
            comparison = series.astype("string").str.contains(value, regex=False, na=False)
        else:
            raise ValueError("Unsupported filter operator.")
        mask &= comparison.fillna(False)
    return df.loc[mask].copy()


def _columns(df: pd.DataFrame, value: object) -> list[str]:
    if not isinstance(value, list) or not value or any(not isinstance(name, str) or name not in df.columns for name in value):
        raise ValueError("Choose one or more existing columns.")
    return value


def apply_manipulation_plan(df: pd.DataFrame, plan: dict) -> tuple[pd.DataFrame, str]:
    """Run only the transformations explicitly supported by the application."""
    if not isinstance(plan, dict):
        raise ValueError("Invalid transformation plan.")
    if "steps" in plan:
        steps = plan["steps"]
        if not isinstance(steps, list) or not 1 <= len(steps) <= 5 or any(not isinstance(step, dict) or "steps" in step for step in steps):
            raise ValueError("Provide between one and five supported transformation steps.")
        result, messages = df, []
        for step in steps:
            result, message = apply_manipulation_plan(result, step)
            messages.append(message)
        return result, " ".join(messages)
    action = plan.get("action")
    if action == "filter_rows":
        result = apply_filter(df, plan.get("filters"))
        return result, f"Filtered rows from {len(df):,} to {len(result):,}."

    if action == "drop_columns":
        columns = _columns(df, plan.get("columns"))
        return df.drop(columns=columns), f"Dropped columns: {', '.join(columns)}."

    if action == "rename_columns":
        mapping = plan.get("mapping")
        if not isinstance(mapping, dict) or not mapping or any(
            not isinstance(old, str) or old not in df.columns or not isinstance(new, str) or not new.strip()
            for old, new in mapping.items()
        ):
            raise ValueError("Provide valid existing columns and nonempty new names.")
        renamed = df.rename(columns=mapping)
        if not renamed.columns.is_unique:
            raise ValueError("Renaming would create duplicate column names.")
        return renamed, f"Renamed {len(mapping)} column(s)."

    if action == "fill_nulls":
        column = plan.get("column")
        strategy = plan.get("strategy")
        if column not in df.columns or strategy not in {"mean", "median", "mode", "zero"}:
            raise ValueError("Choose an existing column and a supported fill strategy.")
        result = df.copy()
        if strategy in {"mean", "median"}:
            if not pd.api.types.is_numeric_dtype(result[column]):
                raise ValueError("Mean and median require a numeric column.")
            value = getattr(result[column], strategy)()
        elif strategy == "mode":
            modes = result[column].mode()
            if modes.empty:
                raise ValueError("No mode is available for this column.")
            value = modes.iloc[0]
        else:
            value = 0
        if pd.isna(value):
            raise ValueError("No fill value is available for this column.")
        count = int(result[column].isna().sum())
        result[column] = result[column].fillna(value)
        return result, f"Filled {count:,} missing value(s) in {column}."

    if action == "drop_duplicates":
        result = df.drop_duplicates().copy()
        return result, f"Removed {len(df) - len(result):,} duplicate row(s)."

    if action == "sort_rows":
        columns = _columns(df, plan.get("columns"))
        ascending = plan.get("ascending", True)
        if not isinstance(ascending, bool):
            raise ValueError("Sort direction must be ascending or descending.")
        result = df.sort_values(columns, ascending=ascending, kind="mergesort").copy()
        direction = "ascending" if ascending else "descending"
        return result, f"Sorted {len(result):,} rows by {', '.join(columns)} ({direction})."

    if action == "group_rows":
        group_by = _columns(df, plan.get("group_by"))
        method = plan.get("aggregation", "count")
        if method == "count":
            result = df.groupby(group_by, dropna=False).size().reset_index(name="count")
        elif method in {"sum", "mean", "median", "min", "max"}:
            column = plan.get("column")
            if column not in df.columns or not pd.api.types.is_numeric_dtype(df[column]):
                raise ValueError("Grouping requires an existing numeric target column.")
            result = df.groupby(group_by, dropna=False)[column].agg(method).reset_index()
        else:
            raise ValueError("Unsupported grouping method.")
        return result, f"Grouped {len(df):,} rows into {len(result):,} group(s) by {', '.join(group_by)}."

    raise ValueError("I can filter, sort, group, rename or drop columns, fill missing values, and remove duplicates. Please rephrase the request.")


def data_manipulator(state: AnalystState) -> dict:
    user_query = state.get("user_query", "")
    resolved = state.get("resolved_query") or user_query
    session_id = state["session_id"]
    df = state.get("manipulated_data")
    if df is None:
        df = state.get("cleaned_data")
    if not isinstance(df, pd.DataFrame):
        return {"answer": "Analyze a dataset before requesting a transformation.", "mutation_applied": False, "manipulation_plan": {}}

    prompt = (
        "Convert the user's instruction into a JSON transformation plan. Return only a JSON object, never code. "
        'Every transformation object must have a string "action" field and its arguments as sibling fields. '
        'Example for one transformation: {"action":"filter_rows","filters":[{"column":"region","operator":"eq","value":"East"}]}. '
        'For multiple changes, return {"steps":[plan1,plan2]} in order, with at most five transformation objects. '
        "Supported actions and argument fields: drop_columns (columns), filter_rows (filters), "
        "rename_columns (mapping), fill_nulls (column, strategy), drop_duplicates (no arguments), "
        "sort_rows (columns, ascending), group_rows (group_by, aggregation, column). "
        "Use arrays for columns and group_by, an old-to-new name object for mapping, and a boolean for ascending. "
        "For filters, combine conditions with AND and use operators eq, ne, gt, gte, lt, lte, in, contains. "
        "For fill_nulls, strategies are mean, median, mode, zero. For group_rows, aggregation is count, sum, mean, median, min, or max; column is needed except for count. "
        "Use only exact available column names. If the action is unsupported, return {\"action\":\"unsupported\"}.\n"
        f"Available columns: {list(df.columns)}\nInstruction: {resolved}"
    )
    try:
        plan = parse_json_object(invoke_llm(prompt, agent_id=6).strip())
        result, answer = apply_manipulation_plan(df, plan)
        applied = True
    except ValueError as exc:
        plan, result, answer, applied = {}, None, str(exc), False
    except Exception:
        plan, result, answer, applied = {}, None, "I couldn't complete that transformation. Please try again.", False

    append_memory(session_id, {
        "question": user_query, "answer": answer, "intent": "manipulation", "download_available": applied,
    })
    updates = {"manipulation_plan": plan, "answer": answer, "mutation_applied": applied}
    if applied:
        updates["manipulated_data"] = result
    return updates
