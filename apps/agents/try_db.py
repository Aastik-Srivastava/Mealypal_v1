from dotenv import load_dotenv; load_dotenv()
import os
from supabase import create_client
from db import FoodDB

db = FoodDB(create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]))
org = "cd342354-a906-484f-8804-2bc7b633aed7"
print(db.find_exact(org, "Poha"))
print(db.find_alias(org, "Dal Tadka"))
print(len(db.find_contains(org, "paneer")))
print(db.get_meal_types(org))