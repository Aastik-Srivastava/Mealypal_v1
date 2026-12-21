from dotenv import load_dotenv; load_dotenv()
import os
from pydantic import BaseModel
from langchain_google_genai import ChatGoogleGenerativeAI

class Dish(BaseModel):
    name: str
    is_veg: bool

llm = ChatGoogleGenerativeAI(model=os.environ["AGENT_MODEL"], temperature=0)
out = llm.with_structured_output(Dish).invoke("Extract: Paneer Butter Masala")
print(out)