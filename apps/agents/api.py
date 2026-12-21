"""HTTP API for menu ingestion."""

import base64
import os
import time
import traceback
from datetime import date
from typing import Any, NoReturn
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.types import Command
from pydantic import BaseModel, Field
from supabase import create_client

from coach.agent import run_coach
from db import FoodDB
from ingestion.graph import build_graph


load_dotenv()

client = create_client(
    os.environ["SUPABASE_URL"],
    os.environ["SUPABASE_SERVICE_ROLE_KEY"],
)
db = FoodDB(client)
llm = ChatGoogleGenerativeAI(
    model=os.environ["AGENT_MODEL"],
    temperature=0,
)
graph = build_graph(llm, db)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ApprovalRequest(BaseModel):
    items: list[dict[str, Any]]


class CoachRequest(BaseModel):
    user_id: str
    org_id: str
    message: str = Field(min_length=1)


def _is_rate_limit_error(exc: Exception) -> bool:
    message = str(exc).lower()
    markers = ("429", "resource_exhausted", "resourceexhausted", "rate")
    return any(marker in message for marker in markers)


def _raise_api_error(exc: Exception) -> NoReturn:
    """Translate provider rate limits and log unexpected errors."""
    if _is_rate_limit_error(exc):
        raise HTTPException(
            status_code=429,
            detail="AI rate limit, retry in a minute",
        ) from exc
    traceback.print_exc()
    raise HTTPException(
        status_code=500,
        detail="Internal server error",
    ) from exc


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}


@app.post("/coach")
def coach(request: CoachRequest) -> dict[str, str]:
    if not request.message.strip():
        raise HTTPException(status_code=422, detail="message must not be empty")
    try:
        reply = run_coach(
            llm,
            client,
            request.user_id,
            request.org_id,
            request.message,
            date.today().isoformat(),
        )
        return {"reply": reply}
    except HTTPException as exc:
        if _is_rate_limit_error(exc):
            _raise_api_error(exc)
        raise
    except Exception as exc:
        _raise_api_error(exc)


# TODO: verify the Supabase JWT instead of trusting org_id/user_id from the client
@app.post("/ingest")
def ingest(
    org_id: str = Form(...),
    user_id: str = Form(...),
    week_start: str = Form(...),
    text: str | None = Form(None),
    image: UploadFile | None = File(None),
) -> dict[str, Any]:
    started_at = time.perf_counter()
    try:
        try:
            start_date = date.fromisoformat(week_start)
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail="week_start must be a Monday",
            ) from exc
        if start_date.weekday() != 0:
            raise HTTPException(
                status_code=400,
                detail="week_start must be a Monday",
            )
        if (text is None or not text.strip()) and image is None:
            raise HTTPException(
                status_code=400,
                detail="text or image is required",
            )

        thread_id = str(uuid4())
        image_b64 = ""
        image_mime = ""
        if image is not None:
            image_b64 = base64.b64encode(image.file.read()).decode("ascii")
            image_mime = image.content_type or "application/octet-stream"

        result = graph.invoke(
            {
                "org_id": org_id,
                "user_id": user_id,
                "week_start": week_start,
                "text": text or "",
                "image_b64": image_b64,
                "image_mime": image_mime,
            },
            {"configurable": {"thread_id": thread_id}},
        )
        if result.get("error"):
            raise HTTPException(status_code=422, detail=result["error"])
        if "__interrupt__" not in result:
            raise RuntimeError("Ingestion did not pause for review")

        proposal = result["__interrupt__"][0].value["proposal"]
        duration_ms = int((time.perf_counter() - started_at) * 1000)
        db.log_agent_run(
            org_id,
            user_id,
            "ingestion",
            "awaiting_review",
            duration_ms,
            {"thread_id": thread_id, "items": len(proposal)},
        )
        return {"thread_id": thread_id, "proposal": proposal}
    except HTTPException as exc:
        if _is_rate_limit_error(exc):
            _raise_api_error(exc)
        raise
    except Exception as exc:
        _raise_api_error(exc)


# TODO: verify the Supabase JWT instead of trusting org_id/user_id from the client
@app.post("/ingest/{thread_id}/approve")
def approve_ingestion(
    thread_id: str,
    request: ApprovalRequest,
) -> dict[str, int]:
    started_at = time.perf_counter()
    config = {"configurable": {"thread_id": thread_id}}
    try:
        state = graph.get_state(config)
        if not state.values or not state.next:
            raise HTTPException(
                status_code=404,
                detail="No pending review for this thread",
            )

        out = graph.invoke(Command(resume={"items": request.items}), config)
        skipped = out.get("skipped", 0)
        duration_ms = int((time.perf_counter() - started_at) * 1000)
        db.log_agent_run(
            out["org_id"],
            out["user_id"],
            "ingestion",
            "completed",
            duration_ms,
            {
                "thread_id": thread_id,
                "saved": out["saved"],
                "skipped": skipped,
            },
        )
        return {"saved": out["saved"], "skipped": skipped}
    except HTTPException as exc:
        if _is_rate_limit_error(exc):
            _raise_api_error(exc)
        raise
    except Exception as exc:
        _raise_api_error(exc)
