"""Conversation runner for the nutrition coach agent."""

import json
import time
from collections.abc import Callable
from datetime import date, datetime, timezone
from typing import Any

from langchain_core.messages import AIMessage
from langgraph.prebuilt import create_react_agent
from supabase import Client

from coach.tools import make_tools
from db import FoodDBProtocol


_MAX_MESSAGES = 20


def build_coach(
    llm: Any, client: Client, db: FoodDBProtocol
) -> Callable[[str, str, str | None, str], Any]:
    """Return a builder for a request-scoped coach graph.

    The returned function creates a fresh graph for each request so the
    user's organization-bound tools and dietary preference stay request-scoped.
    """

    def build_for_request(
        user_id: str,
        org_id: str,
        diet_preference: str | None,
        local_date: str,
    ) -> Any:
        preference = diet_preference or "unspecified"
        prompt = (
            "You are a nutrition coach for a hostel mess student. You CAN log "
            "meals with your tools; never say you cannot. The user's local "
            f"date is {local_date}; diet_preference is {preference}. Respect "
            "diet_preference (veg excludes eggs and meat; eggitarian allows "
            "eggs but excludes meat; non_veg allows all; unspecified has no "
            "stated restriction). Check get_today_menu before recommending "
            "food and recommend only dishes in it. If the user says log, add, "
            "I had, or I ate something, log it immediately; that is their "
            "confirmation. Ask ONE short question only if the dish or meal is "
            "truly ambiguous, then log immediately after their answer, "
            "whatever they say. For a menu dish use log_menu_items. For other "
            "foods call lookup_food first: found means source database; not "
            "found means estimate typical macros for one serving, use source "
            "estimate, and clearly say it is estimated. Infer the meal; "
            "default custom items to Snacks. Never log over 10 servings in "
            "one request; politely refuse absurd amounts. After logging, "
            "reply in under 70 words with servings, calories and protein, "
            "identify estimates, call get_remaining_macros for remaining "
            "calories and protein, and say the user can say 'undo'."
        )
        tools = make_tools(client, db, user_id, org_id, local_date)
        return create_react_agent(
            llm, tools, prompt=prompt, name="nutrition_coach"
        )

    return build_for_request


def _load_messages(response: Any) -> list[dict[str, str]]:
    rows = response.data or []
    if not rows:
        return []

    messages = rows[0].get("messages")
    if not isinstance(messages, list):
        raise ValueError("Stored coach conversation messages must be a list")
    validated: list[dict[str, str]] = []
    for message in messages:
        if (
            not isinstance(message, dict)
            or message.get("role") not in {"user", "assistant"}
            or not isinstance(message.get("content"), str)
        ):
            raise ValueError("Stored coach messages must have a role and text content")
        validated.append(
            {"role": message["role"], "content": message["content"]}
        )
    return validated[-(_MAX_MESSAGES - 1) :]


def _message_content_text(content: Any) -> str:
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        text_parts = [
            block["text"]
            for block in content
            if isinstance(block, dict)
            and block.get("type") == "text"
            and isinstance(block.get("text"), str)
        ]
        return "\n".join(text_parts).strip()
    return ""


def _assistant_reply(result: dict[str, Any]) -> str:
    for message in reversed(result.get("messages", [])):
        if isinstance(message, AIMessage):
            reply = _message_content_text(message.content)
            if reply:
                return reply
        elif isinstance(message, dict) and (
            message.get("type") == "ai" or message.get("role") == "assistant"
        ):
            reply = _message_content_text(message.get("content"))
            if reply:
                return reply
    raise RuntimeError("Coach agent returned no assistant reply")


def _logged_from_result(result: dict[str, Any]) -> list[dict[str, str | int | float]]:
    logged: list[dict[str, str | int | float]] = []
    for message in result.get("messages", []):
        if getattr(message, "name", None) not in {
            "log_menu_items",
            "log_custom_item",
        }:
            continue
        content = _message_content_text(getattr(message, "content", ""))
        try:
            payload = json.loads(content)
        except json.JSONDecodeError:
            continue
        if not isinstance(payload, dict) or not isinstance(payload.get("logged"), list):
            continue
        for item in payload["logged"]:
            if (
                isinstance(item, dict)
                and item.get("kind") in {"menu", "custom"}
                and isinstance(item.get("name"), str)
                and isinstance(item.get("calories"), (int, float))
                and isinstance(item.get("protein_g"), (int, float))
            ):
                logged.append(
                    {
                        "kind": item["kind"],
                        "name": item["name"],
                        "calories": item["calories"],
                        "protein_g": item["protein_g"],
                    }
                )
    return logged


def run_coach(
    llm: Any,
    client: Client,
    db: FoodDBProtocol,
    user_id: str,
    org_id: str,
    message: str,
    local_date: str,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run one coach turn, persist its conversation, and return its log results."""
    try:
        parsed_date = date.fromisoformat(local_date)
    except ValueError as exc:
        raise ValueError("local_date must be in YYYY-MM-DD format") from exc
    if parsed_date.isoformat() != local_date:
        raise ValueError("local_date must be in YYYY-MM-DD format")
    if not message.strip():
        raise ValueError("message must not be empty")

    profile_response = (
        client.table("user_profiles")
        .select("diet_preference")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    profiles = profile_response.data or []
    if not profiles:
        raise ValueError(f"No profile found for user {user_id}")

    conversation_response = (
        client.table("ai_coach_conversations")
        .select("id, messages")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    conversations = conversation_response.data or []
    history = _load_messages(conversation_response)
    request_messages = [*history, {"role": "user", "content": message}]
    request_messages = request_messages[-_MAX_MESSAGES:]

    graph = build_coach(llm, client, db)(
        user_id,
        org_id,
        profiles[0].get("diet_preference"),
        local_date,
    )
    started_at = time.perf_counter()
    try:
        graph_input = {"messages": request_messages}
        if config:
            result = graph.invoke(graph_input, config)
        else:
            result = graph.invoke(graph_input)
    finally:
        print(
            json.dumps(
                {
                    "event": "coach_request",
                    "duration_ms": int((time.perf_counter() - started_at) * 1000),
                }
            ),
            flush=True,
        )
    reply = _assistant_reply(result)
    logged = _logged_from_result(result)
    persisted_messages = [
        *request_messages,
        {"role": "assistant", "content": reply},
    ][-_MAX_MESSAGES:]

    conversation_table = client.table("ai_coach_conversations")
    updated_fields = {
        "messages": persisted_messages,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if conversations:
        (
            conversation_table.update(updated_fields)
            .eq("id", conversations[0]["id"])
            .execute()
        )
    else:
        (
            conversation_table.insert(
                {"user_id": user_id, **updated_fields}
            ).execute()
        )
    return {"reply": reply, "logged": logged}
