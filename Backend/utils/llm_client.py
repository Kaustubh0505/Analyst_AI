import logging
from functools import lru_cache

from groq import APIError
from langchain_groq import ChatGroq

from config import GROQ_API_KEY, GROQ_API_KEYS, GROQ_MODEL

logger = logging.getLogger(__name__)


@lru_cache(maxsize=None)
def get_llm(agent_id: int) -> ChatGroq:
    """Get a Groq client using the agent key or the configured default."""
    api_key = GROQ_API_KEYS.get(agent_id) or GROQ_API_KEY
    if not api_key:
        logger.warning("Groq API key is missing for agent %s", agent_id)
        raise RuntimeError("Configure GROQ_API_KEY or a numbered Groq API key.")

    return ChatGroq(model=GROQ_MODEL, groq_api_key=api_key, temperature=0.1, timeout=20, max_retries=1)


def invoke_llm(prompt: str, agent_id: int = 1) -> str:
    """Return the final answer text expected by the agents' parsers."""
    llm = get_llm(agent_id)
    options = {}
    if llm.model_name in {"openai/gpt-oss-120b", "openai/gpt-oss-20b"}:
        options = {"include_reasoning": False, "reasoning_effort": "low"}

    try:
        response = llm.invoke(prompt, **options)
    except APIError as exc:
        status = getattr(exc, "status_code", None)
        logger.warning(
            "Groq request failed for agent %s using %s (%s, HTTP status %s)",
            agent_id, llm.model_name, type(exc).__name__, status,
        )
        message = f"Groq request failed (HTTP {status})." if status else "Could not reach Groq."
        raise RuntimeError(message) from None

    if not isinstance(response.content, str) or not response.content.strip():
        logger.warning("Groq returned no answer text for agent %s using %s", agent_id, llm.model_name)
        raise RuntimeError("Groq returned no answer text.")
    return response.content.strip()
