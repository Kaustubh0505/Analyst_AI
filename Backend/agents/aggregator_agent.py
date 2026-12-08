import json
import pandas as pd
from state.analyst_state import AnalystState
from utils.llm_client import invoke_llm

def aggregator_agent(state: AnalystState) -> dict:
    """
    Agent 7 — Aggregator & Insight Discovery Agent
    1. Summarizes data for suggested charts.
    2. Discovers new insights through multi-column grouping.
    """
    df: pd.DataFrame = state.get("cleaned_data")
    if df is None:
        return {"aggregated_charts": [], "grouped_insights": []}

    charts = state.get("charts", [])
    eda_results = state.get("eda_results", {})
    
    # ---------------------------------------------------------
    # 1. Insight Discovery via Grouping
    # ---------------------------------------------------------
    discovery_prompt = f"""
### ROLE
You are a Lead Data Analyst. Your task is to identify the most commercially significant groupings in this dataset.

### DATA CONTEXT (EDA)
{json.dumps(eda_results, indent=2, default=str)}

### TASK
Suggest up to 5 useful aggregations. Use one grouping column and, for sum or mean, one numeric target column.
Use exact column names. Both column fields must be strings, never arrays. For count, the target can be omitted.

### OUTPUT FORMAT (JSON ONLY)
[
  {{
    "group_by": "column_name",
    "target": "column_name",
    "agg": "sum|mean|count",
    "reason": "Why this grouping matters"
  }}
]
"""
    discovery_findings = []
    try:
        discovery_res = invoke_llm(discovery_prompt, agent_id=7)
        # Attempt to parse
        import re
        match = re.search(r"\[.*\]", discovery_res, re.DOTALL)
        if match:
            grouping_plans = json.loads(match.group())
            numeric_columns = df.select_dtypes(include="number").columns
            for plan in grouping_plans:
                if not isinstance(plan, dict):
                    continue
                g_col = plan.get("group_by")
                t_col = plan.get("target")
                agg_func = plan.get("agg", "count")
                if not isinstance(g_col, str) or g_col not in df.columns:
                    continue
                if agg_func not in ("count", "sum", "mean"):
                    continue
                if agg_func != "count" and (
                    not isinstance(t_col, str) or t_col not in numeric_columns
                ):
                    continue

                groups = df.groupby(g_col)
                totals = groups.size() if agg_func == "count" else groups[t_col].agg(agg_func).dropna()
                if totals.empty:
                    continue

                leader = totals.idxmax()
                discovery_findings.append(
                    f"**{g_col.title()} Analysis**: '{leader}' leads with {totals.loc[leader]} ({agg_func}). "
                    f"{plan.get('reason', '')}"
                )

    except Exception as e:
        print(f"Discovery phase failed: {e}")

    # ---------------------------------------------------------
    # 2. Chart Aggregation
    # ---------------------------------------------------------
    aggregated_charts = []
    for chart in charts:
        ctype = chart.get("type")
        x = chart.get("x")
        y = chart.get("y")
        
        try:
            if ctype in ["bar", "pie"]:
                # Grouped aggregation
                if y and y in df.columns and x in df.columns:
                    # Determine agg method based on column name or default to sum
                    method = "sum" if "revenue" in y.lower() or "sales" in y.lower() or "price" in y.lower() else "mean"
                    agg_df = df.groupby(x)[y].agg(method).reset_index()
                elif x in df.columns:
                    agg_df = df.groupby(x).size().reset_index(name="Count")
                    y = "Count"
                else:
                    continue
                
                # Sort and Limit
                agg_df = agg_df.sort_values(by=y, ascending=False).head(15)
                chart_data = agg_df.to_dict(orient="records")
                
            elif ctype == "histogram":
                # Raw distribution data for histograms is usually better, 
                # but we'll send a larger sample (up to 2000) instead of current 25
                if x in df.columns:
                    chart_data = df[[x]].dropna().head(2000).to_dict(orient="records")
                else:
                    continue
                    
            elif ctype == "line":
                # Group by X (usually time) and aggregate Y
                if x in df.columns and y in df.columns:
                    agg_df = df.groupby(x)[y].mean().reset_index()
                    chart_data = agg_df.to_dict(orient="records")
                else:
                    continue
            
            elif ctype == "scatter":
                # Sample for scatter plots to keep it clean
                if x in df.columns and y in df.columns:
                    chart_data = df[[x, y]].dropna().head(1000).to_dict(orient="records")
                else:
                    continue
            
            else:
                # Fallback for heatmap etc (handled by frontend normally)
                chart_data = []

            aggregated_charts.append({
                "spec": chart,
                "data": chart_data
            })
            
        except Exception as e:
            print(f"Aggregation for chart {chart.get('title')} failed: {e}")
            aggregated_charts.append({"spec": chart, "data": []})

    return {
        "aggregated_charts": aggregated_charts,
        "grouped_insights": discovery_findings
    }
