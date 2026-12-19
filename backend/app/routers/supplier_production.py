import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.database import get_db
from app.core.dependencies import require_supplier_user
from app.models.enums import StoreType
from app.models.inventory import StoreInventory
from app.models.product import Product
from app.models.store import Store
from app.models.supplier_production import SupplierProductionBatch
from app.models.user import User
from app.repository.notification import NotificationRepository
from app.repository.user import UserRepository
from app.services.notification import NotificationService
from app.schemas.supplier_inventory import SupplierInventoryItem
from app.schemas.supplier_production import SupplierProductionBatchResponse, SupplierProductionRequest


router = APIRouter(prefix="/supplier/production", tags=["Supplier Production"])


def _inventory_query():
    return select(StoreInventory).options(
        joinedload(StoreInventory.product).joinedload(Product.category),
        joinedload(StoreInventory.store_category),
    )


def _inventory_item(inventory: StoreInventory) -> SupplierInventoryItem:
    return SupplierInventoryItem(
        product_id=inventory.product_id,
        barcode=inventory.product.barcode,
        name=inventory.custom_name or inventory.product.original_name,
        category_name=inventory.product.category.name if inventory.product.category else "Chưa phân loại",
        store_category_id=inventory.store_category_id,
        store_category_name=inventory.store_category.name if inventory.store_category else None,
        image_url=inventory.product.image_url,
        wholesale_price=inventory.selling_price,
        production_cost=inventory.cost_price,
        min_stock_alert=inventory.low_stock_threshold,
        stock_quantity=inventory.quantity,
        updated_at=inventory.updated_at,
    )


@router.post("", response_model=SupplierInventoryItem)
async def record_production_batch(
    payload: SupplierProductionRequest,
    current_user: User = Depends(require_supplier_user),
    db: AsyncSession = Depends(get_db),
) -> SupplierInventoryItem:
    store = await db.get(Store, current_user.store_id)
    if store is None or store.store_type != StoreType.SUPPLIER:
        raise HTTPException(status_code=403, detail="Chỉ tài khoản nhà cung ứng mới được ghi nhận sản xuất.")

    result = await db.execute(
        _inventory_query()
        .where(
            StoreInventory.store_id == current_user.store_id,
            StoreInventory.product_id == payload.product_id,
        )
        .with_for_update(of=StoreInventory)
    )
    inventory = result.unique().scalar_one_or_none()
    if inventory is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm trong kho xưởng.")

    if inventory.quantity + payload.quantity > 2_147_483_647:
        raise HTTPException(
            status_code=422,
            detail="Tồn kho sau khi ghi nhận sản xuất vượt quá giới hạn cho phép.",
        )
    inventory.quantity += payload.quantity
    db.add(SupplierProductionBatch(
        supplier_store_id=current_user.store_id,
        product_id=inventory.product_id,
        quantity=payload.quantity,
        unit_production_cost=inventory.cost_price,
        recorded_by=current_user.id,
    ))
    if isinstance(db, AsyncSession):
        notification_service = NotificationService(
            notification_repo=NotificationRepository(db),
            user_repo=UserRepository(db),
        )
        await notification_service.sync_low_stock_state(
            store_id=current_user.store_id,
            inventory=inventory,
            product_name=inventory.custom_name or inventory.product.original_name,
        )
    await db.commit()
    await db.refresh(inventory)
    result = await db.execute(_inventory_query().where(StoreInventory.id == inventory.id))
    return _inventory_item(result.unique().scalar_one())


@router.get("/batches", response_model=list[SupplierProductionBatchResponse])
async def list_production_batches(
    limit: int = 100,
    current_user: User = Depends(require_supplier_user),
    db: AsyncSession = Depends(get_db),
) -> list[SupplierProductionBatchResponse]:
    store = await db.get(Store, current_user.store_id)
    if store is None or store.store_type != StoreType.SUPPLIER:
        raise HTTPException(status_code=403, detail="Chỉ tài khoản nhà cung ứng mới xem được lịch sử sản xuất.")

    result = await db.execute(
        select(SupplierProductionBatch, Product.original_name)
        .join(Product, Product.id == SupplierProductionBatch.product_id)
        .where(SupplierProductionBatch.supplier_store_id == current_user.store_id)
        .order_by(SupplierProductionBatch.produced_at.desc())
        .limit(max(1, min(limit, 200)))
    )
    return [
        SupplierProductionBatchResponse(
            id=batch.id,
            product_id=batch.product_id,
            product_name=product_name,
            quantity=batch.quantity,
            unit_production_cost=batch.unit_production_cost,
            produced_at=batch.produced_at,
        )
        for batch, product_name in result.all()
    ]
