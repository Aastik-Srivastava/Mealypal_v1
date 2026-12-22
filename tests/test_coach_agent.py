from types import SimpleNamespace

from langchain_core.messages import AIMessage

from coach import agent as coach_agent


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
        self.config = None

    def invoke(self, graph_input: dict, config: dict | None = None) -> dict:
        self.input = graph_input
        self.config = config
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
        lambda _llm, _client, _db: graph_builder,
    )
    config = {"callbacks": [object()]}

    response = coach_agent.run_coach(
        object(),
        client,
        object(),
        "user-1",
        "org-1",
        "Yes, please.",
        "2026-12-21",
        config=config,
    )

    assert response == {"reply": "Try the lentil bowl.", "logged": []}
    assert graph.config == config
    assert len(graph.input["messages"]) == 20
    assert graph.input["messages"][-1] == {
        "role": "user",
        "content": "Yes, please.",
    }
    assert len(client.saved["messages"]) == 20
    assert client.saved["messages"][-1] == {
        "role": "assistant",
        "content": response["reply"],
    }
    assert client.save_operation == "update"
    assert client.saved["messages"][-1]["content"] == response["reply"]
    assert captured["args"][3] == "2026-12-21"


def test_run_coach_inserts_conversation_when_missing(monkeypatch) -> None:
    client = FakeClient(None)
    graph = FakeGraph()
    monkeypatch.setattr(
        coach_agent,
        "build_coach",
        lambda _llm, _client, _db: lambda *_args: graph,
    )

    coach_agent.run_coach(
        object(),
        client,
        object(),
        "user-1",
        "org-1",
        "What is on the menu?",
        "2026-12-21",
    )

    assert client.save_operation == "insert"
    assert client.saved["user_id"] == "user-1"
