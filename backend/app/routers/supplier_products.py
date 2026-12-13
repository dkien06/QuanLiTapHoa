from decimal import Decimal
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_supplier_owner
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.supplier_product import SupplierProductCreateResponse
from app.services.supplier_product import SupplierProductService


router = APIRouter(prefix="/supplier/products", tags=["Supplier Products"])


@router.post("", response_model=SupplierProductCreateResponse, status_code=201)
async def create_supplier_product(
    barcode: str = Form(..., min_length=1, max_length=50),
    name: str = Form(..., min_length=1, max_length=255),
    system_category_id: uuid.UUID = Form(...),
    store_category_id: uuid.UUID = Form(...),
    production_cost: Decimal = Form(..., ge=0, max_digits=14, decimal_places=2),
    wholesale_price: Decimal = Form(..., ge=0, max_digits=14, decimal_places=2),
    first_batch_quantity: int = Form(..., gt=0, le=2_147_483_647),
    description: Optional[str] = Form(default=None, max_length=5000),
    image: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(require_supplier_owner),
    db: AsyncSession = Depends(get_db),
) -> SupplierProductCreateResponse:
    """Create or reuse a catalog product and record its first supplier stock batch."""
    if current_user.role != UserRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ chủ xưởng mới được tạo sản phẩm.",
        )
    service = SupplierProductService(db)
    return await service.create_product_and_first_batch(
        supplier_store_id=current_user.store_id,
        recorded_by=current_user.id,
        barcode=barcode,
        name=name,
        system_category_id=system_category_id,
        store_category_id=store_category_id,
        production_cost=production_cost,
        wholesale_price=wholesale_price,
        first_batch_quantity=first_batch_quantity,
        description=description,
        image=image,
    )
