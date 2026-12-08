import json
import re
import itertools
import pandas as pd
from state.analyst_state import AnalystState
from utils.llm_client import invoke_llm


def visualization_agent(state: AnalystState) -> dict:
    """
    Agent 4 — Visualization Agent (Enhanced)
    Generates high-quality, valid chart suggestions.
    """

    eda_results = state["eda_results"]

    # -------------------------------
    # Prepare EDA JSON (trim if large)
    # -------------------------------
    eda_json = json.dumps(eda_results, indent=2, default=str)

    if len(eda_json) > 8000:
        eda_json = eda_json[:8000] + "..."

    # -------------------------------
    # 🔥 Improved Prompt
    # -------------------------------
    prompt = f"""
### ROLE
You are a Senior Data Visualization Expert. Your goal is to design a set of charts for an executive dashboard that reveal the most critical insights from the dataset.

### EDA CONTEXT (JSON)
{eda_json}

### DESIGN PRINCIPLES
1.  **Relevance**: Only suggest charts for columns with significant variance or important business metrics.
2.  **Clarity**: Avoid dense scatter plots if there are >500 data points; use histograms instead.
3.  **Appropriateness**:
    *   `histogram`: Price distributions, quantity ranges.
    *   `bar`: Sales by Category, Count by Region.
    *   `line`: Revenue over Time (requires date column).
    *   `scatter`: Relationship between two numeric variables (e.g., Discount vs. Profit).
    *   `pie`: ONLY for small segments (e.g., Gender, Yes/No).
    *   `heatmap`: Correlation matrix for all numeric columns.

### STRICT OUTPUT FORMAT
Return ONLY a valid JSON array of objects. No intro, no markdown blocks, no code fences.
[
  {{
    "type": "bar|line|scatter|histogram|pie|heatmap",
    "x": "column_name",
    "y": "column_name (required for bar, line, scatter)",
    "title": "A descriptive, insight-focused title"
  }}
]

### GUARDRAILS
- Use ONLY exact column names from the context.
- Suggest up to 7 high-quality suggestions.
- Do NOT provide an intro or outro.
"""


    # -------------------------------
    # Call LLM
    # -------------------------------
    try:
        response = invoke_llm(prompt, agent_id=2)
        # Debug (optional)
        # print("RAW RESPONSE:\n", response)
    except Exception as e:
        response = "[]"

    # -------------------------------
    # Extract JSON safely
    # -------------------------------
    charts = []

    try:
        # Try direct parse
        charts = json.loads(response)
    except Exception:
        # Fallback regex extraction
        match = re.search(r"\[.*\]", response, re.DOTALL)
        if match:
            try:
                charts = json.loads(match.group())
            except Exception:
                charts = []
        else:
            charts = []


    df = state["cleaned_data"]
    def identifier(name):
        return bool(re.search(r"(^|_)(id|code|zip|postal|index|number)(_|$)", str(name), re.I))

    numeric = [c for c in df.select_dtypes(include="number").columns
               if not identifier(c) and df[c].nunique(dropna=True) > 1]
    categories = [c for c in df.columns if not identifier(c) and
                  not pd.api.types.is_numeric_dtype(df[c]) and
                  not pd.api.types.is_datetime64_any_dtype(df[c]) and
                  1 < df[c].nunique(dropna=True) <= 30]
    dates = [c for c in df.columns if pd.api.types.is_datetime64_any_dtype(df[c])
             and df[c].nunique(dropna=True) > 1]
    candidates = []
    for chart in charts if isinstance(charts, list) else []:
        if not isinstance(chart, dict):
            continue
        kind, x, y = chart.get("type"), chart.get("x"), chart.get("y")
        if not isinstance(x, str) or (y is not None and not isinstance(y, str)):
            continue
        if kind == "pie":
            kind, y = "bar", None
        if ((kind == "histogram" and x in numeric) or
            (kind == "bar" and x in categories and (y is None or y in numeric)) or
            (kind == "scatter" and x in numeric and y in numeric and x != y) or
            (kind == "line" and x in dates and y in numeric)):
            candidates.append((kind, x, y))
    candidates += [("bar", c, None) for c in categories]
    candidates += [("histogram", c, None) for c in numeric]
    candidates += [("line", d, n) for d in dates for n in numeric]
    candidates += [("scatter", a, b) for a, b in itertools.combinations(numeric, 2)]
    candidates += [("bar", c, n) for c in categories for n in numeric]
    unique = []
    seen = set()
    for kind, x, y in candidates:
        key = (kind, *sorted((x, y))) if kind == "scatter" else (kind, x, y)
        if key not in seen:
            seen.add(key)
            unique.append((kind, x, y))
    selected = []
    for kind in ("line", "bar", "histogram", "scatter"):
        candidate = next((c for c in unique if c[0] == kind), None)
        if candidate:
            selected.append(candidate)
    selected += [c for c in unique if c not in selected]
    return {"charts": [{"type": kind, "x": x, "y": y,
                        "title": f"{kind.title()} of {x}"} for kind, x, y in selected[:7]]}
