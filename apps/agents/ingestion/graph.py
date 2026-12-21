"""LangGraph construction for food menu ingestion."""

from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph

from db import FoodDBProtocol
from .nodes import IngestionNodes, StructuredLLM
from .schemas import IngestState


def build_graph(
    llm: StructuredLLM,
    db: FoodDBProtocol,
    checkpointer: BaseCheckpointSaver[Any] | None = None,
) -> CompiledStateGraph[IngestState, Any, IngestState, IngestState]:
    """Build and compile the menu ingestion workflow."""
    nodes = IngestionNodes(llm, db)
    graph = StateGraph(IngestState)
    graph.add_node("load_meal_types", nodes.load_meal_types)
    graph.add_node("extract", nodes.extract)
    graph.add_node("match", nodes.match)
    graph.add_node("resolve", nodes.resolve)
    graph.add_node("estimate", nodes.estimate)
    graph.add_node("validate", nodes.validate)
    graph.add_node("review", nodes.review)
    graph.add_node("save", nodes.save)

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

    saver = checkpointer if checkpointer is not None else MemorySaver()
    return graph.compile(checkpointer=saver)
