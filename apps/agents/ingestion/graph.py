"""LangGraph construction for food menu ingestion."""

import json
import time
from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from db import FoodDBProtocol
from ingestion.nodes import IngestionNodes, StructuredLLM
from ingestion.schemas import IngestState


def build_graph(
    llm: StructuredLLM,
    db: FoodDBProtocol,
    checkpointer: BaseCheckpointSaver[Any],
    fast_llm: StructuredLLM | None = None,
) -> CompiledStateGraph[IngestState, Any, IngestState, IngestState]:
    """Build and compile the menu ingestion workflow."""
    nodes = IngestionNodes(llm, db, fast_llm)
    graph = StateGraph(IngestState)
    def timed_node(name: str, node: Any) -> Any:
        def run(state: IngestState) -> dict[str, Any]:
            started_at = time.perf_counter()
            try:
                return node(state)
            finally:
                print(
                    json.dumps(
                        {
                            "event": "ingestion_node",
                            "node": name,
                            "duration_ms": int(
                                (time.perf_counter() - started_at) * 1000
                            ),
                        }
                    ),
                    flush=True,
                )
        return run

    graph.add_node("load_meal_types", timed_node("load_meal_types", nodes.load_meal_types))
    graph.add_node("extract", timed_node("extract", nodes.extract))
    graph.add_node("match", timed_node("match", nodes.match))
    graph.add_node("resolve", timed_node("resolve", nodes.resolve))
    graph.add_node("estimate", timed_node("estimate", nodes.estimate))
    graph.add_node("validate", timed_node("validate", nodes.validate))
    graph.add_node("review", timed_node("review", nodes.review))
    graph.add_node("save", timed_node("save", nodes.save))

    graph.add_edge(START, "load_meal_types")
    graph.add_edge("load_meal_types", "extract")
    graph.add_conditional_edges(
        "extract",
        lambda state: "error" if state.get("error") else "match",
        {"error": END, "match": "match"},
    )
    graph.add_edge("match", "resolve")
    graph.add_edge("resolve", "estimate")
    graph.add_edge("estimate", "validate")
    graph.add_conditional_edges(
        "validate",
        nodes.route_after_validate,
        {"estimate": "estimate", "review": "review"},
    )
    graph.add_edge("review", "save")
    graph.add_edge("save", END)

    return graph.compile(checkpointer=checkpointer)
