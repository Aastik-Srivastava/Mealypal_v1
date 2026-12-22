"""HTTP API for menu ingestion."""

import base64
import json
import os
import sqlite3
import time
import traceback
from datetime import date
from pathlib import Path
from typing import Annotated, Any, NoReturn
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command
from pydantic import BaseModel, Field
from supabase import create_client

from coach.agent import run_coach
from db import FoodDB
from ingestion.graph import build_graph


load_dotenv()

langfuse_config: dict[str, Any] = {}
if (
    os.environ.get("LANGFUSE_PUBLIC_KEY")
    and os.environ.get("LANGFUSE_SECRET_KEY")
):
    from langfuse.langchain import CallbackHandler

    langfuse_config = {"callbacks": [CallbackHandler()]}

for required_env in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "AGENT_MODEL"):
    if not os.environ.get(required_env):
        raise RuntimeError(f"Missing required environment variable: {required_env}")

supabase_url = os.environ["SUPABASE_URL"]
supabase_service_role_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
agent_model = os.environ["AGENT_MODEL"]
fast_model = os.environ.get("AGENT_MODEL_FAST", agent_model)

client = create_client(supabase_url, supabase_service_role_key)
db = FoodDB(client)
llm = ChatGoogleGenerativeAI(
    model=agent_model,
    timeout=int(os.environ.get("AGENT_LLM_TIMEOUT_SECONDS", "60")),
    max_retries=2,
)
fast_llm = ChatGoogleGenerativeAI(
    model=fast_model,
    timeout=int(os.environ.get("AGENT_LLM_TIMEOUT_SECONDS", "60")),
    max_retries=2,
)
checkpoint_path = Path(__file__).resolve().parent / "checkpoints.db"
checkpoint_connection = sqlite3.connect(
    checkpoint_path,
    check_same_thread=False,
)
checkpointer = SqliteSaver(checkpoint_connection)
checkpointer.setup()
graph = build_graph(llm, db, checkpointer, fast_llm=fast_llm)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.environ.get(
            "CORS_ALLOWED_ORIGINS",
            "http://localhost:5173",
        ).split(",")
        if origin.strip()
    ],
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)
bearer_auth = HTTPBearer(auto_error=False)


@app.middleware("http")
async def request_timing(request, call_next):
    request_id = str(uuid4())
    started_at = time.perf_counter()
    response = await call_next(request)
    duration_ms = int((time.perf_counter() - started_at) * 1000)
    print(
        json.dumps(
            {
                "event": "http_request",
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": duration_ms,
            }
        ),
        flush=True,
    )
    response.headers["X-Request-ID"] = request_id
    return response


class AuthIdentity:
    def __init__(self, user_id: str, org_id: str, role: str) -> None:
        self.user_id = user_id
        self.org_id = org_id
        self.role = role


def _authorize(
    credentials: HTTPAuthorizationCredentials | None,
    org_id: str,
    require_admin: bool = False,
) -> AuthIdentity:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Missing bearer access token")

    try:
        auth_result = client.auth.get_user(credentials.credentials)
        user = getattr(auth_result, "user", None)
        user_id = getattr(user, "id", None)
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired access token") from exc
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired access token")

    try:
        response = (
            client.table("org_members")
            .select("role")
            .eq("organization_id", org_id)
            .eq("user_id", str(user_id))
            .eq("is_active", True)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Could not verify organization membership") from exc

    rows = response.data or []
    if not rows:
        raise HTTPException(status_code=403, detail="Not an active member of this organization")
    role = rows[0].get("role")
    if require_admin and role != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return AuthIdentity(str(user_id), org_id, role)


class ApprovalRequest(BaseModel):
    items: list[dict[str, Any]]


class CoachRequest(BaseModel):
    org_id: str
    message: str = Field(min_length=1)
    local_date: date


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
    try:
        client.table("organizations").select("id").limit(1).execute()
        database = True
    except Exception:
        database = False
    return {"ok": database, "database": database, "model_configured": bool(agent_model)}


@app.post("/coach")
def coach(
    request: CoachRequest,
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_auth),
    ],
) -> dict[str, Any]:
    if not request.message.strip():
        raise HTTPException(status_code=422, detail="message must not be empty")
    identity = _authorize(credentials, request.org_id)
    try:
        reply = run_coach(
            llm,
            client,
            db,
            identity.user_id,
            identity.org_id,
            request.message,
            request.local_date.isoformat(),
            config=langfuse_config,
        )
        return reply
    except HTTPException as exc:
        if _is_rate_limit_error(exc):
            _raise_api_error(exc)
        raise
    except Exception as exc:
        _raise_api_error(exc)


@app.post("/ingest")
async def ingest(
    org_id: str = Form(...),
    week_start: str = Form(...),
    text: str | None = Form(None),
    image: UploadFile | None = File(None),
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_auth),
    ] = None,
) -> dict[str, Any]:
    identity = _authorize(credentials, org_id, require_admin=True)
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
        if text is not None and len(text) > 100_000:
            raise HTTPException(status_code=413, detail="Text exceeds 100,000 characters")

        thread_id = str(uuid4())
        image_b64 = ""
        image_mime = ""
        if image is not None:
            allowed_image_types = {"image/jpeg", "image/png", "image/webp"}
            if image.content_type not in allowed_image_types:
                raise HTTPException(
                    status_code=415,
                    detail="Image must be JPEG, PNG, or WebP",
                )
            image_bytes = await image.read()
            if len(image_bytes) > 10 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="Image exceeds 10 MB")
            image_b64 = base64.b64encode(image_bytes).decode("ascii")
            image_mime = image.content_type or "application/octet-stream"

        result = graph.invoke(
            {
                "org_id": org_id,
                "user_id": identity.user_id,
                "week_start": week_start,
                "text": text or "",
                "image_b64": image_b64,
                "image_mime": image_mime,
            },
            {
                "configurable": {"thread_id": thread_id},
                **langfuse_config,
            },
        )
        if result.get("error"):
            raise HTTPException(status_code=422, detail=result["error"])
        if "__interrupt__" not in result:
            raise RuntimeError("Ingestion did not pause for review")

        proposal = result["__interrupt__"][0].value["proposal"]
        duration_ms = int((time.perf_counter() - started_at) * 1000)
        db.log_agent_run(
            org_id,
            identity.user_id,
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


@app.post("/ingest/{thread_id}/approve")
def approve_ingestion(
    thread_id: str,
    request: ApprovalRequest,
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_auth),
    ] = None,
) -> dict[str, Any]:
    started_at = time.perf_counter()
    config = {"configurable": {"thread_id": thread_id}}
    try:
        state = graph.get_state(config)
        if not state.values or not state.next:
            raise HTTPException(
                status_code=404,
                detail="Review expired, please upload again",
            )
        thread_org_id = state.values.get("org_id")
        if not thread_org_id:
            raise HTTPException(status_code=404, detail="Review does not belong to an organization")
        _authorize(credentials, str(thread_org_id), require_admin=True)

        out = graph.invoke(
            Command(resume={"items": request.items}),
            {**config, **langfuse_config},
        )
        skipped = out.get("skipped", 0)
        skipped_items = out.get("skipped_items", [])
        saved = out["saved"]
        print(
            f"Approve result: saved={saved}, skipped={skipped}, thread_id={thread_id}",
            flush=True,
        )
        duration_ms = int((time.perf_counter() - started_at) * 1000)
        db.log_agent_run(
            out["org_id"],
            out["user_id"],
            "ingestion",
            "completed",
            duration_ms,
            {
                "thread_id": thread_id,
                "saved": saved,
                "skipped": skipped,
            },
        )
        return {
            "saved": saved,
            "skipped": skipped,
            "skipped_items": skipped_items,
        }
    except HTTPException as exc:
        if _is_rate_limit_error(exc):
            _raise_api_error(exc)
        raise
    except Exception as exc:
        _raise_api_error(exc)
