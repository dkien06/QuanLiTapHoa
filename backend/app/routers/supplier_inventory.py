import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.database import get_db
from app.core.dependencies import require_supplier_owner, require_supplier_user
from app.models.enums import StoreType
from app.models.inventory import StoreInventory
from app.models.product import Product
from app.models.store import Store, StoreCategory
from app.models.user import User
from app.repository.notification import NotificationRepository
from app.repository.user import UserRepository
from app.schemas.supplier_inventory import (
    SupplierInventoryItem,
    SupplierInventoryResponse,
    SupplierInventorySearchResponse,
    SupplierInventoryStats,
    SupplierStockUpdateRequest,
    SupplierStockAdjustmentRequest,
)
from app.services.notification import NotificationService

router = APIRouter(prefix="/supplier/inventory", tags=["Supplier Inventory"])
async def _require_supplier(user: User, db: AsyncSession) -> None:
    store = await db.get(Store, user.store_id)
    if store is None or store.store_type != StoreType.SUPPLIER:
        raise HTTPException(status_code=403, detail="Chỉ tài khoản nhà cung ứng mới được truy cập kho xưởng.")


def _item(inventory: StoreInventory) -> SupplierInventoryItem:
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


def _query():
    return (
        select(StoreInventory)
        .options(
            joinedload(StoreInventory.product).joinedload(Product.category),
            joinedload(StoreInventory.store_category),
        )
    )


@router.get("", response_model=SupplierInventoryResponse)
async def list_supplier_inventory(
    current_user: User = Depends(require_supplier_owner),
    db: AsyncSession = Depends(get_db),
) -> SupplierInventoryResponse:
    await _require_supplier(current_user, db)
    rows = (await db.execute(
        _query().where(StoreInventory.store_id == current_user.store_id)
    )).unique().scalars().all()
    rows.sort(key=lambda row: (row.custom_name or row.product.original_name).casefold())
    return SupplierInventoryResponse(
        items=[_item(row) for row in rows],
        stats=SupplierInventoryStats(
            total_products=len(rows),
            total_stock_quantity=sum(row.quantity for row in rows),
            low_stock_count=sum(row.quantity <= row.low_stock_threshold for row in rows),
        ),
    )


@router.get("/search", response_model=SupplierInventorySearchResponse)
async def search_supplier_inventory(
    search: str = Query(..., min_length=1, max_length=100),
    limit: int = Query(default=10, ge=1, le=20),
    current_user: User = Depends(require_supplier_user),
    db: AsyncSession = Depends(get_db),
) -> SupplierInventorySearchResponse:
    await _require_supplier(current_user, db)
    trimmed = search.strip()
    if not trimmed:
        return SupplierInventorySearchResponse(items=[])
    escaped = trimmed.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    term = f"%{escaped}%"
    result = await db.execute(
        _query()
        .join(Product, Product.id == StoreInventory.product_id)
        .where(
            StoreInventory.store_id == current_user.store_id,
            or_(
                Product.original_name.ilike(term, escape="\\"),
                Product.barcode.ilike(term, escape="\\"),
                StoreInventory.custom_name.ilike(term, escape="\\"),
            ),
        )
        .order_by(Product.original_name)
        .limit(limit)
    )
    rows = result.unique().scalars().all()
    return SupplierInventorySearchResponse(items=[_item(row) for row in rows])


@router.patch("/{product_id}", response_model=SupplierInventoryItem)
async def update_supplier_stock(
    product_id: uuid.UUID,
    payload: SupplierStockUpdateRequest,
    current_user: User = Depends(require_supplier_owner),
    db: AsyncSession = Depends(get_db),
) -> SupplierInventoryItem:
    await _require_supplier(current_user, db)
    result = await db.execute(
        _query()
        .where(StoreInventory.store_id == current_user.store_id, StoreInventory.product_id == product_id)
        .with_for_update(of=StoreInventory)
    )
    inventory = result.unique().scalar_one_or_none()
    if inventory is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm trong kho xưởng.")

    quantity = inventory.quantity
    if payload.quantity is not None:
        quantity = payload.quantity if payload.mode == "absolute" else inventory.quantity + payload.quantity
    if quantity < 0:
        raise HTTPException(status_code=422, detail="Tồn kho sau điều chỉnh không được âm.")
    if quantity > 2_147_483_647:
        raise HTTPException(status_code=422, detail="Tồn kho sau điều chỉnh vượt quá giới hạn cho phép.")
    inventory.quantity = quantity
    if "category_id" in payload.model_fields_set:
        if payload.category_id is not None:
            category = await db.scalar(select(StoreCategory).where(
                StoreCategory.id == payload.category_id,
                StoreCategory.store_id == current_user.store_id,
            ))
            if category is None:
                raise HTTPException(status_code=404, detail="Không tìm thấy danh mục kho xưởng.")
        else:
            category = None
        inventory.store_category_id = payload.category_id
        inventory.store_category = category
    if payload.wholesale_price is not None:
        inventory.selling_price = payload.wholesale_price
    if payload.production_cost is not None:
        inventory.cost_price = payload.production_cost
    if payload.min_stock_alert is not None:
        inventory.low_stock_threshold = payload.min_stock_alert
    stock_or_threshold_changed = payload.quantity is not None or payload.min_stock_alert is not None
    if stock_or_threshold_changed:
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
    result = await db.execute(_query().where(StoreInventory.id == inventory.id))
    return _item(result.unique().scalar_one())


@router.patch("/{product_id}/stock", response_model=SupplierInventoryItem)
async def adjust_supplier_stock(
    product_id: uuid.UUID,
    payload: SupplierStockAdjustmentRequest,
    current_user: User = Depends(require_supplier_owner),
    db: AsyncSession = Depends(get_db),
) -> SupplierInventoryItem:
    await _require_supplier(current_user, db)
    result = await db.execute(
        _query()
        .where(StoreInventory.store_id == current_user.store_id, StoreInventory.product_id == product_id)
        .with_for_update(of=StoreInventory)
    )
    inventory = result.unique().scalar_one_or_none()
    if inventory is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm trong kho xưởng.")
    next_quantity = payload.quantity if payload.mode == "absolute" else inventory.quantity + payload.quantity
    if next_quantity < 0:
        raise HTTPException(status_code=422, detail="Tồn kho sau điều chỉnh không được âm.")
    if next_quantity > 2_147_483_647:
        raise HTTPException(status_code=422, detail="Tồn kho sau điều chỉnh vượt quá giới hạn cho phép.")
    inventory.quantity = next_quantity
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
    result = await db.execute(_query().where(StoreInventory.id == inventory.id))
    return _item(result.unique().scalar_one())
