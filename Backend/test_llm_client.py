import json
from functools import partial

import httpx
from langchain_groq import ChatGroq

from utils import llm_client


def test_groq_completion_uses_default_key_and_returns_parseable_answer(monkeypatch):
    def complete(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer test-default-key"
        body = json.loads(request.content)
        assert body["model"] == "openai/gpt-oss-120b"
        assert body["include_reasoning"] is False
        return httpx.Response(200, json={
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": ' {"operation": "count"} '},
                "finish_reason": "stop",
            }],
        })

    llm_client.get_llm.cache_clear()
    try:
        with httpx.Client(transport=httpx.MockTransport(complete)) as client:
            monkeypatch.setattr(llm_client, "GROQ_API_KEYS", {})
            monkeypatch.setattr(llm_client, "GROQ_API_KEY", "test-default-key")
            monkeypatch.setattr(llm_client, "GROQ_MODEL", "openai/gpt-oss-120b")
            monkeypatch.setattr(llm_client, "ChatGroq", partial(ChatGroq, http_client=client))

            assert json.loads(llm_client.invoke_llm("Plan a count", agent_id=5)) == {"operation": "count"}
    finally:
        llm_client.get_llm.cache_clear()
