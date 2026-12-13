import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class SupplierProductionRequest(BaseModel):
    product_id: uuid.UUID
    quantity: int = Field(gt=0, le=2_147_483_647)


class SupplierProductionBatchResponse(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID
    product_name: str
    quantity: int
    unit_production_cost: Decimal
    produced_at: datetime

    model_config = ConfigDict(from_attributes=True)
