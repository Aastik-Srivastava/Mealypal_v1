"""Conversation runner for the nutrition coach agent."""

import re
from collections.abc import Callable
from datetime import date, datetime, timezone
from typing import Any

from langchain_core.messages import AIMessage
from langgraph.prebuilt import create_react_agent
from supabase import Client

from .tools import make_tools


_MAX_MESSAGES = 20
_AFFIRMATIVE = re.compile(
    r"^(?:yes|yeah|yep|sure|okay|ok|go ahead|please do|confirm|confirmed|do it|log it)\b",
    re.IGNORECASE,
)
_NEGATION = re.compile(r"\b(?:no|not|don't|do not|wait|cancel)\b", re.IGNORECASE)


def build_coach(
    llm: Any, client: Client
) -> Callable[[str, str, str | None, str, bool], Any]:
    """Return a builder for a user-scoped coach graph.

    The returned function creates a fresh graph for each request so the
    user's organization-bound tools and dietary preference stay request-scoped.
    """

    def build_for_request(
        user_id: str,
        org_id: str,
        diet_preference: str | None,
        today_iso: str,
        allow_logging: bool,
    ) -> Any:
        preference = diet_preference or "unspecified"
        prompt = (
            "You are a nutrition coach for a student in a hostel mess. "
            f"Today is {today_iso}. The student's diet_preference is "
            f"{preference}. Respect it in every recommendation: veg excludes "
            "eggs and meat; eggitarian allows eggs but excludes meat; non_veg "
            "allows all foods; unspecified has no stated diet restriction. "
            f"Call get_today_menu with date {today_iso} before recommending food, "
            "and recommend only items that appear in that menu. Never invent "
            "menu items. Use get_remaining_macros with the same date when "
            "assessing nutrition. If today's menu cannot close the nutritional "
            "gap, say so and suggest one simple extra snack; this is the only "
            "off-menu food recommendation allowed. Before calling log_item, "
            "ask the student explicitly whether they want the item logged and "
            "wait for their confirmation. If they request logging without "
            "having confirmed, ask first and do not call the tool. When calling "
            "log_item, pass the exact UUID in the menu item's id field, never "
            "its name, and never invent or alter an item ID. Keep every reply "
            "under 120 words."
        )
        tools = make_tools(client, user_id, org_id)
        if not allow_logging:
            tools = [coach_tool for coach_tool in tools if coach_tool.name != "log_item"]
        return create_react_agent(llm, tools, prompt=prompt, name="nutrition_coach")

    return build_for_request


def _is_log_confirmation(history: list[dict[str, str]], message: str) -> bool:
    if not history or history[-1]["role"] != "assistant":
        return False
    previous_reply = history[-1]["content"].lower()
    current_reply = message.strip()
    return (
        "log" in previous_reply
        and ("?" in previous_reply or "confirm" in previous_reply)
        and bool(_AFFIRMATIVE.match(current_reply))
        and not bool(_NEGATION.search(current_reply))
    )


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


def run_coach(
    llm: Any,
    client: Client,
    user_id: str,
    org_id: str,
    message: str,
    today_iso: str,
) -> str:
    """Run one coach turn, persist its conversation, and return the reply."""
    try:
        parsed_date = date.fromisoformat(today_iso)
    except ValueError as exc:
        raise ValueError("today_iso must be in YYYY-MM-DD format") from exc
    if parsed_date.isoformat() != today_iso:
        raise ValueError("today_iso must be in YYYY-MM-DD format")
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
    allow_logging = _is_log_confirmation(history, message)
    request_messages = [*history, {"role": "user", "content": message}]
    request_messages = request_messages[-_MAX_MESSAGES:]

    graph = build_coach(llm, client)(
        user_id,
        org_id,
        profiles[0].get("diet_preference"),
        today_iso,
        allow_logging,
    )
    result = graph.invoke({"messages": request_messages})
    reply = _assistant_reply(result)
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
    return reply
