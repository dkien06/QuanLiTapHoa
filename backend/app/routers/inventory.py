import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.repository.inventory import InventoryRepository
from app.repository.notification import NotificationRepository
from app.repository.user import UserRepository
from app.services.notification import NotificationService
from app.schemas.inventory import (
    InventoryListItem,
    InventoryListResponse,
    InventoryStatsResponse,
    InventorySuggestionItem,
    InventorySuggestionResponse,
    InventoryUpdateRequest,
)
from app.repository.inventory import normalize_search_text
from app.models.store import StoreCategory
from app.models.inventory import StoreInventory
from app.schemas.inventory import (
    StoreCategoryCreateRequest,
    StoreCategoryItem, StoreCategoryListResponse, StoreCategoryUpdateRequest,
)

router = APIRouter(prefix="/inventory", tags=["Inventory"])


@router.patch("/{product_id}", response_model=InventoryListItem)
async def update_inventory_item(
    product_id: uuid.UUID,
    payload: InventoryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InventoryListItem:
    """Update a store-specific selling price and low-stock threshold."""
    repository = InventoryRepository(db)
    item = await repository.get_store_inventory_item(
        current_user.store_id, product_id
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm trong kho.")

    if payload.quantity is not None:
        next_quantity = payload.quantity if payload.mode == "absolute" else item.quantity + payload.quantity
        if next_quantity < 0:
            raise HTTPException(status_code=422, detail="Tồn kho sau điều chỉnh không được âm.")
        item.quantity = next_quantity
    if payload.selling_price is not None:
        item.selling_price = payload.selling_price
    if payload.cost_price is not None:
        item.cost_price = payload.cost_price
    if payload.min_stock_alert is not None:
        item.low_stock_threshold = payload.min_stock_alert
    category = None
    if "category_id" in payload.model_fields_set and payload.category_id is not None:
        category = await db.scalar(select(StoreCategory).where(
            StoreCategory.id == payload.category_id,
            StoreCategory.store_id == current_user.store_id,
        ))
        if category is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy danh mục trong cửa hàng.")
    if "category_id" in payload.model_fields_set:
        item.store_category_id = payload.category_id
        item.store_category = category
    if item.quantity <= item.low_stock_threshold:
        notification_service = NotificationService(
            notification_repo=NotificationRepository(db),
            user_repo=UserRepository(db),
        )
        await notification_service.notify_low_stock(
            store_id=current_user.store_id,
            inventory=item,
            product_name=item.custom_name or item.product.original_name,
        )
    await db.commit()
    await db.refresh(item)

    return InventoryListItem(
        product_id=item.product_id,
        barcode=item.product.barcode,
        name=item.custom_name or item.product.original_name,
        unit="sản phẩm",
        category_id=item.store_category_id,
        category_name=item.store_category.name if item.store_category else None,
        system_category_name=item.product.category.name if item.product.category else None,
        image_url=item.product.image_url,
        stock_quantity=item.quantity,
        cost_price=item.cost_price,
        selling_price=item.selling_price,
        min_stock_alert=item.low_stock_threshold,
        status=(
            "CRITICAL" if item.quantity <= item.low_stock_threshold
            else "LOW" if item.quantity <= 10
            else "NORMAL"
        ),
        updated_at=item.updated_at,
    )


@router.get("/categories", response_model=StoreCategoryListResponse)
async def list_store_categories(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StoreCategoryListResponse:
    rows = (await db.execute(
        select(StoreCategory, func.count(StoreInventory.id))
        .outerjoin(StoreInventory, (StoreInventory.store_category_id == StoreCategory.id) & (StoreInventory.store_id == StoreCategory.store_id))
        .where(StoreCategory.store_id == current_user.store_id)
        .group_by(StoreCategory.id)
        .order_by(StoreCategory.name)
    )).all()
    return StoreCategoryListResponse(items=[
        StoreCategoryItem(id=category.id, name=category.name, product_count=count)
        for category, count in rows
    ])


@router.post("/categories", response_model=StoreCategoryItem, status_code=201)
async def create_store_category(
    payload: StoreCategoryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StoreCategoryItem:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Tên danh mục không được để trống.")
    if await db.scalar(select(StoreCategory.id).where(StoreCategory.store_id == current_user.store_id, func.lower(StoreCategory.name) == name.lower())):
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại.")
    category = StoreCategory(store_id=current_user.store_id, name=name)
    db.add(category)
    await db.commit()
    await db.refresh(category)
    return StoreCategoryItem(id=category.id, name=category.name, product_count=0)


@router.patch("/categories/{category_id}", response_model=StoreCategoryItem)
async def rename_store_category(
    category_id: uuid.UUID,
    payload: StoreCategoryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StoreCategoryItem:
    category = await db.scalar(select(StoreCategory).where(StoreCategory.id == category_id, StoreCategory.store_id == current_user.store_id))
    if category is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục.")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Tên danh mục không được để trống.")
    if await db.scalar(select(StoreCategory.id).where(StoreCategory.store_id == current_user.store_id, func.lower(StoreCategory.name) == name.lower(), StoreCategory.id != category_id)):
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại.")
    category.name = name
    count = await db.scalar(select(func.count(StoreInventory.id)).where(StoreInventory.store_id == current_user.store_id, StoreInventory.store_category_id == category_id)) or 0
    await db.commit()
    return StoreCategoryItem(id=category.id, name=category.name, product_count=count)


@router.delete("/categories/{category_id}", status_code=204)
async def delete_store_category(
    category_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    category = await db.scalar(select(StoreCategory).where(StoreCategory.id == category_id, StoreCategory.store_id == current_user.store_id))
    if category is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục.")
    count = await db.scalar(select(func.count(StoreInventory.id)).where(StoreInventory.store_id == current_user.store_id, StoreInventory.store_category_id == category_id)) or 0
    if count:
        raise HTTPException(status_code=409, detail="Không thể xóa danh mục đang có sản phẩm. Hãy gỡ danh mục khỏi các sản phẩm trước.")
    await db.delete(category)
    await db.commit()


@router.get("", response_model=InventoryListResponse)
async def get_inventory(
    search: str = Query(default="", max_length=100),
    category: str = Query(default="", max_length=100),
    low_stock_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InventoryListResponse:
    """Return this store's inventory page, filters, categories and stock stats."""
    repository = InventoryRepository(db)
    all_items = await repository.get_store_inventory(current_user.store_id)

    categories = sorted({
        item.store_category.name
        for item in all_items
        if item.store_category is not None
    }, key=normalize_search_text)

    total_stock_quantity = sum(item.quantity for item in all_items)
    critical_count = sum(
        item.quantity <= item.low_stock_threshold for item in all_items
    )
    low_stock_count = sum(
        item.quantity <= item.low_stock_threshold or item.quantity <= 10
        for item in all_items
    )
    stats = InventoryStatsResponse(
        total_products=len(all_items),
        total_stock_quantity=total_stock_quantity,
        low_stock_count=low_stock_count,
        critical_count=critical_count,
        total_cost_value=sum(
            (item.cost_price * item.quantity for item in all_items), start=0
        ),
        total_retail_value=sum(
            (item.selling_price * item.quantity for item in all_items), start=0
        ),
    )

    search_text = normalize_search_text(search)
    category_text = normalize_search_text(category)
    filtered_items = []
    for item in all_items:
        name = item.custom_name or item.product.original_name
        if search_text and (
            search_text not in normalize_search_text(name)
            and search_text not in normalize_search_text(item.product.barcode)
        ):
            continue
        if category_text and (
            item.store_category is None
            or normalize_search_text(item.store_category.name) != category_text
        ):
            continue
        if low_stock_only and item.quantity > 10 and item.quantity > item.low_stock_threshold:
            continue
        filtered_items.append(item)

    filtered_items.sort(key=lambda item: normalize_search_text(
        item.custom_name or item.product.original_name
    ))
    total = len(filtered_items)
    total_pages = max(1, (total + page_size - 1) // page_size)
    effective_page = min(page, total_pages)
    start = (effective_page - 1) * page_size
    page_items = filtered_items[start:start + page_size]

    return InventoryListResponse(
        items=[
            InventoryListItem(
                product_id=item.product_id,
                barcode=item.product.barcode,
                name=item.custom_name or item.product.original_name,
                unit="sản phẩm",
                category_id=item.store_category_id,
                category_name=item.store_category.name if item.store_category else None,
                system_category_name=item.product.category.name if item.product.category else None,
                image_url=item.product.image_url,
                stock_quantity=item.quantity,
                cost_price=item.cost_price,
                selling_price=item.selling_price,
                min_stock_alert=item.low_stock_threshold,
                status=(
                    "CRITICAL" if item.quantity <= item.low_stock_threshold
                    else "LOW" if item.quantity <= 10
                    else "NORMAL"
                ),
                updated_at=item.updated_at,
            )
            for item in page_items
        ],
        page=effective_page,
        page_size=page_size,
        total=total,
        total_pages=total_pages,
        categories=categories,
        stats=stats,
    )


@router.get("/suggestions", response_model=InventorySuggestionResponse)
async def get_inventory_suggestions(
    search: str = Query(..., min_length=1, max_length=100),
    limit: int = Query(default=5, ge=1, le=5),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> InventorySuggestionResponse:
    """Search this user's store inventory for POS autocomplete suggestions."""
    normalized_search = search.strip()
    if not normalized_search:
        return InventorySuggestionResponse(items=[], count=0)

    repository = InventoryRepository(db)
    inventory_items = await repository.search_suggestions(
        store_id=current_user.store_id,
        search=normalized_search,
        limit=limit,
    )

    items = [
        InventorySuggestionItem(
            product_id=item.product_id,
            barcode=item.product.barcode,
            name=item.custom_name or item.product.original_name,
            unit="sản phẩm",
            selling_price=item.selling_price,
            stock_quantity=item.quantity,
            category_name=item.store_category.name if item.store_category else None,
            image_url=item.product.image_url,
        )
        for item in inventory_items
    ]
    return InventorySuggestionResponse(items=items, count=len(items))
