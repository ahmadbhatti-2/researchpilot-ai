"""Model output helpers shared by the JSON-emitting nodes (plan, evidence, verify).

Free and small models wrap JSON in prose or fences even when told not to, and a small model that
hits its token limit stops mid-object. Both cases are handled here so the nodes do not each grow
their own regex.
"""

from __future__ import annotations

import json
import re
from typing import Any


def iter_json_objects(text: str) -> list[str]:
    """Every complete `{...}` substring, including nested ones.

    A truncated outer object is skipped, but the claim objects inside it are still returned — that
    is what makes a length-truncated answer salvageable instead of a total loss.
    """
    found: list[str] = []
    stack: list[int] = []
    in_string = False
    escaped = False
    for index, char in enumerate(text):
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char == "{":
            stack.append(index)
        elif char == "}" and stack:
            start = stack.pop()
            found.append(text[start : index + 1])
    return found


def extract_claims(text: str) -> list[dict[str, Any]]:
    """Claims from well-formed *or* truncated model output.

    Returns `[]` rather than raising: the evidence node treats "no usable claims" and "unparsable
    output" the same way — that page contributes nothing and the report says so.
    """
    try:
        payload = extract_json_object(text)
    except (ValueError, json.JSONDecodeError):
        payload = {}

    items = payload.get("claims")
    if isinstance(items, list):
        return [item for item in items if isinstance(item, dict)]

    salvaged: list[dict[str, Any]] = []
    for raw in iter_json_objects(text):
        try:
            item = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if isinstance(item, dict) and "claim" in item and "excerpt" in item:
            salvaged.append(item)
    return salvaged


def extract_verifications(text: str) -> dict[int, dict[str, Any]]:
    """Index → verdict, from well-formed *or* truncated verifier output.

    A missing index simply means "no verdict for that claim"; the caller keeps such a row
    `unverified` rather than guessing a status for it.
    """
    try:
        payload = extract_json_object(text)
    except (ValueError, json.JSONDecodeError):
        payload = {}

    items = payload.get("verifications")
    if not isinstance(items, list):
        items = []
        for raw in iter_json_objects(text):
            try:
                item = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if isinstance(item, dict) and "index" in item and "status" in item:
                items.append(item)

    verdicts: dict[int, dict[str, Any]] = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        raw_index = item.get("index")
        if not isinstance(raw_index, (int, str)):
            continue
        try:
            index = int(raw_index)
        except ValueError:
            continue
        verdicts[index] = item
    return verdicts


def extract_json_object(text: str) -> dict[str, Any]:
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    candidate = fenced.group(1) if fenced else text
    start, end = candidate.find("{"), candidate.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no json object in model output")
    parsed = json.loads(candidate[start : end + 1])
    if not isinstance(parsed, dict):
        raise ValueError("model output is not a json object")
    return parsed
