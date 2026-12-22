# Mealypal Agent API

Run from this directory:

```bash
cp .env.example .env
pip install -r requirements.txt
uvicorn api:app --reload --port 8000
```

Required environment variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `AGENT_MODEL`

Optional:

- `AGENT_MODEL_FAST`
- `AGENT_LLM_TIMEOUT_SECONDS` (default `60`)
- `CORS_ALLOWED_ORIGINS` (comma-separated, default `http://localhost:5173`)

All write endpoints require `Authorization: Bearer <Supabase access token>`.
The server verifies the token and derives the user ID from it. `/ingest` and
`/ingest/{thread_id}/approve` require an active admin membership in the selected
organization. `/coach` requires active membership.

Do not send service-role keys or `SUPABASE_SERVICE_ROLE_KEY` to the web app.
