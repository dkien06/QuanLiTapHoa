from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class ManualPurchaseReceipt(Base):
    """A single manually received purchase line, kept as an immutable cost record."""

    __tablename__ = "manual_purchase_receipts"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_manual_receipt_quantity_positive"),
        CheckConstraint("unit_cost >= 0", name="ck_manual_receipt_unit_cost_positive"),
        CheckConstraint("total_amount >= 0", name="ck_manual_receipt_total_positive"),
        ForeignKeyConstraint(
            ["store_id", "recorded_by"],
            ["users.store_id", "users.id"],
            name="fk_manual_receipt_recorder_same_store",
        ),
        Index("idx_manual_receipts_store_received", "store_id", text("received_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    store_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("stores.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id"), nullable=False
    )
    supplier_name: Mapped[str] = mapped_column(String(150), nullable=False)
    quantity: Mapped[int] = mapped_column(nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    recorded_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
