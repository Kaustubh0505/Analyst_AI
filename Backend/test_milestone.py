import json
from unittest.mock import patch

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from agents.data_cleaner import data_cleaner
from agents.data_manipulator import apply_filter, data_manipulator
from graph.workflow import query_graph
from main import app
from routers.upload import _sessions


def test_cleaner_does_not_execute_model_code():
    raw = pd.DataFrame({"Sale Date": ["2026-01-01", None], "Amount": [1, None]})
    with patch("agents.data_cleaner.invoke_llm", return_value="```python\nraise RuntimeError('executed')\n```"):
        result = data_cleaner({"raw_data": raw})
    assert list(result["cleaned_data"].columns) == ["sale_date", "amount"]
    assert result["cleaned_data"].isna().sum().sum() == 0
    assert "rule-based" in result["cleaning_report"]


def test_filter_rejects_expressions_and_uses_literal_text():
    frame = pd.DataFrame({"city": ["NYC", "a.b", "abc"], "sales": [10, 20, 30]})
    result = apply_filter(frame, [{"column": "city", "operator": "contains", "value": "a.b"}])
    assert result["city"].tolist() == ["a.b"]
    with pytest.raises(ValueError, match="Unsupported"):
        apply_filter(frame, [{"column": "sales", "operator": "__import__", "value": 1}])


def test_repeated_transformations_use_previous_result():
    state = {"cleaned_data": pd.DataFrame({"sales": [10, 20, 30], "city": ["A", "B", "C"]}), "session_id": "test", "user_query": "filter"}
    plans = [
        {"action": "filter_rows", "filters": [{"column": "sales", "operator": "gt", "value": 10}]},
        {"action": "drop_columns", "columns": ["city"]},
    ]
    with patch("agents.data_manipulator.invoke_llm", side_effect=[json.dumps(p) for p in plans]):
        first = data_manipulator(state)
        second = data_manipulator({**state, "manipulated_data": first["manipulated_data"]})
    assert second["manipulated_data"]["sales"].tolist() == [20, 30]
    assert list(second["manipulated_data"].columns) == ["sales"]


def test_query_graph_preserves_session_id():
    plan = {"action": "drop_duplicates"}
    with patch("agents.qa_agent.invoke_llm", return_value="manipulation"), patch(
        "agents.data_manipulator.invoke_llm", return_value=json.dumps(plan)
    ):
        result = query_graph.invoke({
            "session_id": "isolated-session",
            "user_query": "remove duplicates",
            "cleaned_data": pd.DataFrame({"value": [1, 1]}),
        })
    assert result["session_id"] == "isolated-session"
    assert len(result["manipulated_data"]) == 1


def test_uploads_receive_isolated_session_ids():
    client = TestClient(app)
    _sessions.clear()
    frames = [pd.DataFrame({"first": [1]}), pd.DataFrame({"second": [2]})]
    with patch("routers.upload.save_upload", return_value="ignored.csv"), patch("routers.upload.load_csv", side_effect=frames):
        first = client.post("/upload", files={"file": ("a.csv", b"first\n1", "text/csv")}).json()
        second = client.post("/upload", files={"file": ("b.csv", b"second\n2", "text/csv")}).json()
    assert first["session_id"] != second["session_id"]
    assert list(_sessions[first["session_id"]]["raw_data"].columns) == ["first"]
    assert list(_sessions[second["session_id"]]["raw_data"].columns) == ["second"]
    assert client.get("/report").status_code == 422
    _sessions.clear()
