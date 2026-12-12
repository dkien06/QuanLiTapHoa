from typing import List
from uuid import UUID

from pydantic import BaseModel


class CategoryOption(BaseModel):
    id: UUID
    name: str


class CategoryOptionList(BaseModel):
    items: List[CategoryOption]
