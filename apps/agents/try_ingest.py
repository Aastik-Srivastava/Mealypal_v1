from dotenv import load_dotenv; load_dotenv()
import os
from supabase import create_client
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.types import Command
from db import FoodDB
from ingestion.graph import build_graph

db = FoodDB(create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]))
llm = ChatGoogleGenerativeAI(model=os.environ["AGENT_MODEL"], temperature=0)
g = build_graph(llm, db)
cfg = {"configurable": {"thread_id": "smoke1"}}

res = g.invoke({
    "org_id": "0e82e4f5-09b2-4441-9086-b5eb37777e41", "user_id": "59a13ae9-f5ea-4af2-83c9-746504dd8b36", "week_start": "2026-12-21",
    "text": "Monday Breakfast: Poha, Tea. Monday Lunch: Rice, Dal, Hostel Special Paneer",
}, cfg)
proposal = res["__interrupt__"][0].value["proposal"]
for p in proposal: print(p)

out = g.invoke(Command(resume={"items": proposal}), cfg)
print("saved:", out["saved"], "skipped:", out.get("skipped"))