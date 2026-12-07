import json

import pandas as pd

from agents.data_query import execute_analysis_plan
from memory.memory_store import append_memory, format_memory_for_prompt
from state.analyst_state import AnalystState
from utils.json_response import parse_json_object
from utils.llm_client import invoke_llm


def _current_data(state: AnalystState) -> pd.DataFrame | None:
    for key in ("manipulated_data", "cleaned_data", "raw_data"):
        value = state.get(key)
        if isinstance(value, pd.DataFrame):
            return value
    return None


def _data_context(df: pd.DataFrame) -> str:
    numeric = df.select_dtypes(include="number").iloc[:, :20]
    categorical = df.select_dtypes(exclude="number").iloc[:, :12]
    summary = {
        "shape": {"rows": len(df), "columns": len(df.columns)},
        "columns": {str(name): str(dtype) for name, dtype in df.dtypes.items()},
        "null_counts": {str(name): int(count) for name, count in df.isna().sum().items()},
        "numeric_summary": numeric.describe().round(3).to_dict() if not numeric.empty else {},
        "top_categories": {
            str(name): {str(value): int(count) for value, count in series.value_counts(dropna=False).head(5).items()}
            for name, series in categorical.items()
        },
        "sample_rows": df.head(5).to_dict(orient="records"),
    }
    return json.dumps(summary, default=str)[:11000]


def qa_agent(state: AnalystState) -> dict:
    """Route a chat request and answer read-only questions from current data."""
    user_query = state.get("user_query", "").strip()
    session_id = state["session_id"]
    history = format_memory_for_prompt(session_id)
    resolved = user_query

    if history != "No prior conversation history.":
        try:
            candidate = invoke_llm(
                "Rewrite the latest user request as a standalone request using the chat history. "
                "Preserve whether it asks a question or requests a change. Return only the rewritten request.\n"
                f"History:\n{history[-2500:]}\nLatest request: {user_query}", agent_id=5
            ).strip()
            if candidate:
                resolved = candidate
        except Exception:
            pass

    try:
        intent = invoke_llm(
            "Classify the request as exactly one word: question or manipulation. "
            "A manipulation changes the downloadable dataset: filtering rows, dropping or renaming columns, "
            "filling nulls, removing duplicates, sorting rows, or replacing it with grouped results. "
            "Asking for a calculation, comparison, trend, explanation, or grouped totals is a question. "
            "If unclear, choose question.\n"
            f"Request: {resolved}", agent_id=5
        ).strip().lower()
    except Exception:
        intent = "question"
    if intent not in {"question", "manipulation"}:
        intent = "question"

    updates = {"query_intent": intent, "resolved_query": resolved}
    if intent == "manipulation":
        return updates

    df = _current_data(state)
    if df is None:
        answer = "Upload a CSV before asking about its data."
    elif user_query.lower().strip(".!? ") in {"hi", "hello", "hey"}:
        answer = "Hi! Ask me about a column, a trend, or a calculation in your dataset."
    else:
        columns = {str(name): str(dtype) for name, dtype in df.dtypes.items()}
        try:
            raw_plan = invoke_llm(
                "Plan one exact calculation for the user's question. Return only a JSON object. "
                "Operations: count, distinct, aggregate, value_counts, groupby, correlation, none. "
                "Use none for explanations, broad insights, greetings, or questions requiring external data. "
                "For aggregate use column and aggregation (sum, mean, median, min, max). "
                "For groupby use group_by, optional numeric column, aggregation (count, sum, mean, median, min, max), and optional top_n. "
                "For correlation use column and second_column. For value_counts or distinct use column. "
                "Optional filters is an array of {column, operator, value}; operators: eq, ne, gt, gte, lt, lte, in, contains. "
                "Use only exact available column names. Never return code.\n"
                f"Columns: {json.dumps(columns)}\nQuestion: {resolved}", agent_id=5
            )
            plan = parse_json_object(raw_plan)
        except Exception:
            plan = {"operation": "none"}

        if plan.get("operation") != "none":
            try:
                answer = execute_analysis_plan(df, plan)
            except (ValueError, TypeError, KeyError):
                answer = "I couldn't calculate that from the available columns. Try naming the columns or rephrasing the request."
        else:
            context = _data_context(df)
            insights = [] if state.get("manipulated_data") is not None else state.get("insights", [])[:5]
            try:
                answer = invoke_llm(
                    "Answer the user's question conversationally using only the dataset facts below. "
                    "Do not invent statistics, causes, or external benchmarks. If the facts are insufficient, say so clearly. "
                    "Keep the answer concise.\n"
                    f"Dataset facts: {context}\nExisting insights: {json.dumps(insights)}\n"
                    f"Conversation: {history[-1500:]}\nQuestion: {resolved}", agent_id=5
                ).strip() or "I couldn't determine an answer from this dataset."
            except Exception:
                answer = "The data assistant is temporarily unavailable. Please try again."

    append_memory(session_id, {"question": user_query, "answer": answer, "intent": "question", "download_available": False})
    updates["answer"] = answer
    return updates
