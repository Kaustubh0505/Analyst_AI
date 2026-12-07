from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator
from graph.workflow import query_graph
from memory.memory_store import clear_memory, get_memory
from routers.upload import _sessions

router = APIRouter(prefix="/query", tags=["query"])


class QueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    session_id: str

    @field_validator("question")
    @classmethod
    def question_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a question or instruction.")
        return value


def _session(session_id: str) -> dict:
    session = _sessions.get(session_id)
    if session is None:
        raise HTTPException(status_code=400, detail="No data uploaded for this session.")
    return session


@router.post("")
def query(request: QueryRequest):
    """
    Unified Q&A + manipulation endpoint.
    Routes to answer or data transformation based on classified intent.
    """
    session = _session(request.session_id)
    # The user can start chatting immediately after upload, before running the
    # full analysis pipeline. Keep the uploaded values intact in that case.
    if "cleaned_data" not in session:
        session["cleaned_data"] = session["raw_data"].copy()

    state = {
        **session,
        "user_query": request.question,
        "session_id": request.session_id,
    }

    result = query_graph.invoke(state)

    applied = result.get("mutation_applied") is True
    if applied:
        session["manipulated_data"] = result["manipulated_data"]

    return {
        "answer": result.get("answer", ""),
        "intent": result.get("query_intent", "question"),
        "manipulation_plan": result.get("manipulation_plan"),
        "download_available": applied,
    }


@router.get("/history")
def query_history(session_id: str):
    _session(session_id)
    return {"history": get_memory(session_id)}


@router.delete("/history")
def delete_query_history(session_id: str):
    _session(session_id)
    clear_memory(session_id)
    return {"history": []}
