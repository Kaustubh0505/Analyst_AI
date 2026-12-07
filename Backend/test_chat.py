import json
from unittest.mock import patch

import pandas as pd
from fastapi.testclient import TestClient

from main import app
from memory.memory_store import clear_memory
from routers.upload import _sessions


def test_chat_uses_latest_transformed_data_and_persists_history():
    session_id = "chat-current-data"
    _sessions[session_id] = {
        "raw_data": pd.DataFrame({"region": ["East", "West", "East"], "sales": [10, 20, 30]})
    }
    clear_memory(session_id)
    client = TestClient(app)
    filter_plan = {"action": "filter_rows", "filters": [{"column": "region", "operator": "eq", "value": "East"}]}
    count_plan = {"operation": "aggregate", "column": "sales", "aggregation": "sum"}
    with patch("agents.qa_agent.invoke_llm", side_effect=[
        "manipulation", "Show the total sales for the filtered rows", "question", json.dumps(count_plan)
    ]), patch("agents.data_manipulator.invoke_llm", return_value=json.dumps(filter_plan)):
        first = client.post("/query", json={"session_id": session_id, "question": "Keep only East rows"})
        second = client.post("/query", json={"session_id": session_id, "question": "What is their total sales?"})

    assert first.status_code == 200
    assert first.json()["download_available"] is True
    assert first.json()["manipulation_plan"] == filter_plan
    assert len(_sessions[session_id]["manipulated_data"]) == 2
    assert second.status_code == 200
    assert "40" in second.json()["answer"]
    assert second.json()["download_available"] is False
    history = client.get("/query/history", params={"session_id": session_id}).json()["history"]
    assert [item["question"] for item in history] == ["Keep only East rows", "What is their total sales?"]
    assert client.delete("/query/history", params={"session_id": session_id}).json() == {"history": []}
    assert client.get("/query/history", params={"session_id": session_id}).json() == {"history": []}
    _sessions.pop(session_id)


def test_failed_change_keeps_previous_result_and_direct_upload_can_chat():
    session_id = "chat-failed-change"
    _sessions[session_id] = {"raw_data": pd.DataFrame({"sales": [10, 20, 30]})}
    clear_memory(session_id)
    client = TestClient(app)
    sort_plan = {"action": "sort_rows", "columns": ["sales"], "ascending": False}
    bad_plan = {"action": "drop_columns", "columns": ["missing"]}
    with patch("agents.qa_agent.invoke_llm", side_effect=["manipulation", "Drop missing column", "manipulation"]), patch(
        "agents.data_manipulator.invoke_llm", side_effect=[json.dumps(sort_plan), json.dumps(bad_plan)]
    ):
        good = client.post("/query", json={"session_id": session_id, "question": "Sort sales descending"})
        bad = client.post("/query", json={"session_id": session_id, "question": "Drop missing column"})
    assert good.status_code == 200
    assert good.json()["download_available"] is True
    assert bad.status_code == 200
    assert bad.json()["download_available"] is False
    assert _sessions[session_id]["manipulated_data"]["sales"].tolist() == [30, 20, 10]
    assert client.post("/query", json={"session_id": session_id, "question": "   "}).status_code == 422
    _sessions.pop(session_id)


def test_grouping_transformation_creates_downloadable_table():
    session_id = "chat-grouping"
    _sessions[session_id] = {"cleaned_data": pd.DataFrame({"region": ["East", "East", "West"], "sales": [10, 30, 20]})}
    clear_memory(session_id)
    plan = {"action": "group_rows", "group_by": ["region"], "aggregation": "sum", "column": "sales"}
    with patch("agents.qa_agent.invoke_llm", return_value="manipulation"), patch(
        "agents.data_manipulator.invoke_llm", return_value=json.dumps(plan)
    ):
        response = TestClient(app).post("/query", json={"session_id": session_id, "question": "Group by region and sum sales"})
    assert response.status_code == 200
    assert response.json()["download_available"] is True
    assert dict(_sessions[session_id]["manipulated_data"].values) == {"East": 40, "West": 20}
    _sessions.pop(session_id)


def test_combined_changes_are_atomic():
    from agents.data_manipulator import apply_manipulation_plan

    data = pd.DataFrame({"region": ["East", "West", "East"], "sales": [10, 20, 30]})
    plan = {"steps": [
        {"action": "filter_rows", "filters": [{"column": "region", "operator": "eq", "value": "East"}]},
        {"action": "sort_rows", "columns": ["sales"], "ascending": False},
    ]}
    result, _ = apply_manipulation_plan(data, plan)
    assert result["sales"].tolist() == [30, 10]
    assert data["sales"].tolist() == [10, 20, 30]
