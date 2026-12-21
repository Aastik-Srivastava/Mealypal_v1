from types import SimpleNamespace

from langchain_core.messages import AIMessage

from apps.agents.coach import agent as coach_agent


class FakeQuery:
    def __init__(self, client: "FakeClient", table: str) -> None:
        self.client = client
        self.table = table
        self.operation = "select"
        self.payload = None

    def select(self, _fields: str) -> "FakeQuery":
        return self

    def eq(self, _field: str, _value: str) -> "FakeQuery":
        return self

    def limit(self, _count: int) -> "FakeQuery":
        return self

    def update(self, payload: dict) -> "FakeQuery":
        self.operation = "update"
        self.payload = payload
        return self

    def insert(self, payload: dict) -> "FakeQuery":
        self.operation = "insert"
        self.payload = payload
        return self

    def execute(self) -> SimpleNamespace:
        if self.operation in {"update", "insert"}:
            self.client.saved = self.payload
            self.client.save_operation = self.operation
            return SimpleNamespace(data=[])
        if self.table == "user_profiles":
            return SimpleNamespace(data=[{"diet_preference": "veg"}])
        if self.client.history is None:
            return SimpleNamespace(data=[])
        return SimpleNamespace(
            data=[{"id": "conversation-1", "messages": self.client.history}]
        )


class FakeClient:
    def __init__(self, history: list[dict[str, str]] | None) -> None:
        self.history = history
        self.saved = None
        self.save_operation = None

    def table(self, name: str) -> FakeQuery:
        return FakeQuery(self, name)


class FakeGraph:
    def __init__(self) -> None:
        self.input = None

    def invoke(self, graph_input: dict) -> dict:
        self.input = graph_input
        return {"messages": [AIMessage(content="Try the lentil bowl.")]}


def test_run_coach_persists_only_last_twenty_messages(monkeypatch) -> None:
    history = [
        {"role": "user", "content": f"old user message {index}"}
        if index % 2 == 0
        else {"role": "assistant", "content": f"old assistant message {index}"}
        for index in range(30)
    ]
    history[-1] = {
        "role": "assistant",
        "content": "Would you like me to log the lentil bowl?",
    }
    client = FakeClient(history)
    graph = FakeGraph()
    captured = {}

    def graph_builder(*args):
        captured["args"] = args
        return graph

    monkeypatch.setattr(
        coach_agent,
        "build_coach",
        lambda _llm, _client: graph_builder,
    )

    reply = coach_agent.run_coach(
        object(), client, "user-1", "org-1", "Yes, please.", "2026-12-21"
    )

    assert reply == "Try the lentil bowl."
    assert len(graph.input["messages"]) == 20
    assert graph.input["messages"][-1] == {
        "role": "user",
        "content": "Yes, please.",
    }
    assert len(client.saved["messages"]) == 20
    assert client.saved["messages"][-1] == {
        "role": "assistant",
        "content": reply,
    }
    assert client.save_operation == "update"
    assert client.saved["messages"][-1]["content"] == reply
    assert captured["args"][-1] is True


def test_run_coach_inserts_conversation_when_missing(monkeypatch) -> None:
    client = FakeClient(None)
    graph = FakeGraph()
    monkeypatch.setattr(
        coach_agent,
        "build_coach",
        lambda _llm, _client: lambda *_args: graph,
    )

    coach_agent.run_coach(
        object(), client, "user-1", "org-1", "What is on the menu?", "2026-12-21"
    )

    assert client.save_operation == "insert"
    assert client.saved["user_id"] == "user-1"


def test_build_coach_hides_logging_tool_until_confirmation(monkeypatch) -> None:
    tool_names = ["get_today_menu", "get_remaining_macros", "log_item"]
    monkeypatch.setattr(
        coach_agent,
        "make_tools",
        lambda *_args: [SimpleNamespace(name=name) for name in tool_names],
    )
    captured = {}

    def fake_create_react_agent(_llm, tools, **kwargs):
        captured["tool_names"] = [item.name for item in tools]
        captured["prompt"] = kwargs["prompt"]
        return object()

    monkeypatch.setattr(coach_agent, "create_react_agent", fake_create_react_agent)
    build_for_request = coach_agent.build_coach(object(), object())
    build_for_request("user-1", "org-1", "veg", "2026-12-21", False)

    assert captured["tool_names"] == ["get_today_menu", "get_remaining_macros"]
    assert "under 120 words" in captured["prompt"]
    build_for_request("user-1", "org-1", "veg", "2026-12-21", True)
    assert captured["tool_names"] == tool_names


def test_log_confirmation_requires_prior_confirmation_question() -> None:
    assert coach_agent._is_log_confirmation(
        [{"role": "assistant", "content": "Should I log this?"}], "Yes, do it"
    )
    assert not coach_agent._is_log_confirmation(
        [{"role": "assistant", "content": "Here is your menu."}], "Yes, do it"
    )
    assert not coach_agent._is_log_confirmation(
        [{"role": "assistant", "content": "Should I log this?"}], "No, don't"
    )
