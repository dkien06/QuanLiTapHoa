from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Index, Integer, Numeric, CheckConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class SupplierProductionBatch(Base):
    __tablename__ = "supplier_production_batches"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_supplier_production_quantity_positive"),
        CheckConstraint("unit_production_cost >= 0", name="ck_supplier_production_cost_nonnegative"),
        Index("idx_supplier_production_store_produced", "supplier_store_id", text("produced_at DESC")),
        Index("idx_supplier_production_product_produced", "product_id", text("produced_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    supplier_store_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stores.id"), nullable=False
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_production_cost: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    produced_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    recorded_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    product = relationship("Product")
    supplier_store = relationship("Store")
    recorder = relationship("User")
