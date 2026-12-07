import json


def parse_json_object(response: str) -> dict:
    """Accept a JSON object even when a model wraps it in explanatory text."""
    decoder = json.JSONDecoder()
    for index, character in enumerate(response):
        if character != "{":
            continue
        try:
            value, _ = decoder.raw_decode(response[index:])
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict):
            return value
    raise ValueError("The assistant did not return a valid JSON object.")
