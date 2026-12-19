import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import (
    require_grocery_owner,
    require_grocery_user,
    require_owner,
    require_store_owner,
)
from app.models.category_mapping import CategoryMappingRequest
from app.models.user import User
from app.models.enums import StoreType
from app.models.manual_purchase import ManualPurchaseReceipt
from app.models.product import Product
from app.models.store import Store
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
    ManualImportRequest,
    ManualImportResponse,
    ManualImportHistoryResponse,
)
from app.repository.inventory import normalize_search_text
from app.models.store import StoreCategory
from app.models.inventory import StoreInventory
from app.schemas.inventory import (
    StoreCategoryCreateRequest,
    StoreCategoryItem, StoreCategoryListResponse, StoreCategoryUpdateRequest,
)

router = APIRouter(prefix="/inventory", tags=["Inventory"])

MAX_INT32 = 2_147_483_647
MAX_MONEY = Decimal("999999999999.99")
REPORT_TIMEZONE = timezone(timedelta(hours=7))


def _normalize_dt(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=REPORT_TIMEZONE)
    return dt


@router.get("/manual-imports", response_model=ManualImportHistoryResponse)
async def list_manual_imports(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    start_date: datetime | None = Query(default=None),
    end_date: datetime | None = Query(default=None),
    current_user: User = Depends(require_grocery_owner),
    db: AsyncSession = Depends(get_db),
) -> ManualImportHistoryResponse:
    norm_start = _normalize_dt(start_date)
    norm_end = _normalize_dt(end_date)
    if norm_start is not None and norm_end is not None and norm_start > norm_end:
        raise HTTPException(
            status_code=422,
            detail="Ngày bắt đầu không được lớn hơn ngày kết thúc.",
        )

    base = select(ManualPurchaseReceipt).where(ManualPurchaseReceipt.store_id == current_user.store_id)
    if norm_start is not None:
        base = base.where(ManualPurchaseReceipt.received_at >= norm_start)
    if norm_end is not None:
        base = base.where(ManualPurchaseReceipt.received_at <= norm_end)
    total = await db.scalar(select(func.count()).select_from(base.subquery())) or 0
    receipts = (await db.scalars(
        base.order_by(ManualPurchaseReceipt.received_at.desc())
        .offset((page - 1) * page_size).limit(page_size)
    )).all()

    product_ids = {receipt.product_id for receipt in receipts}
    products_by_id: dict[uuid.UUID, Product] = {}
    inventories_by_product_id: dict[uuid.UUID, StoreInventory] = {}
    if product_ids:
        products_by_id = {
            product.id: product
            for product in (
                await db.scalars(select(Product).where(Product.id.in_(product_ids)))
            ).all()
        }
        inventories_by_product_id = {
            inv.product_id: inv
            for inv in (
                await db.scalars(
                    select(StoreInventory).where(
                        StoreInventory.store_id == current_user.store_id,
                        StoreInventory.product_id.in_(product_ids),
                    )
                )
            ).all()
        }

    items = []
    for receipt in receipts:
        product = products_by_id.get(receipt.product_id)
        inventory = inventories_by_product_id.get(receipt.product_id)
        name = (inventory.custom_name if inventory else None) or (product.original_name if product else "Sản phẩm")
        items.append(ManualImportResponse(
            id=receipt.id,
            order_code=f"MANUAL-{receipt.id.hex[:12].upper()}",
            supplier_name=receipt.supplier_name,
            product_id=receipt.product_id,
            barcode=product.barcode if product else "",
            product_name=name,
            quantity=receipt.quantity,
            unit_price=receipt.unit_cost,
            subtotal=receipt.total_amount,
            total_amount=receipt.total_amount,
            note=receipt.note,
            created_at=receipt.received_at,
            received_at=receipt.received_at,
        ))
    return ManualImportHistoryResponse(
        items=items, total=total, page=page, page_size=page_size,
        total_pages=max(1, (total + page_size - 1) // page_size),
    )


@router.post("/manual-imports", response_model=ManualImportResponse, status_code=201)
async def create_manual_import(
    payload: ManualImportRequest,
    current_user: User = Depends(require_grocery_owner),
    db: AsyncSession = Depends(get_db),
) -> ManualImportResponse:
    store = await db.get(Store, current_user.store_id)
    if store is None or store.store_type != StoreType.GROCERY:
        raise HTTPException(status_code=403, detail="Chỉ cửa hàng tạp hóa được ghi nhận nhập kho thủ công.")

    supplier_name = payload.supplier_name.strip()
    product_name = payload.product_name.strip()
    barcode = payload.barcode.strip()
    if not supplier_name or not product_name or not barcode:
        raise HTTPException(status_code=422, detail="Nhà cung cấp, tên sản phẩm và barcode không được để trống.")

    unit_cost = payload.cost_price
    total_amount = (unit_cost * payload.quantity).quantize(Decimal("0.01"))
    if total_amount > MAX_MONEY:
        raise HTTPException(
            status_code=422,
            detail="Tổng giá trị phiếu nhập vượt quá giới hạn cho phép.",
        )

    try:
        product = await db.scalar(select(Product).where(Product.barcode == barcode).with_for_update())
        if product is None:
            product = Product(barcode=barcode, original_name=product_name)
            db.add(product)
            await db.flush()

        inventory = await db.scalar(
            select(StoreInventory)
            .where(StoreInventory.store_id == current_user.store_id, StoreInventory.product_id == product.id)
            .with_for_update()
        )
        if inventory is None:
            inventory = StoreInventory(
                store_id=current_user.store_id,
                product_id=product.id,
                custom_name=product_name if product_name != product.original_name else None,
                quantity=payload.quantity,
                cost_price=unit_cost,
                selling_price=payload.selling_price if payload.selling_price is not None else unit_cost,
                low_stock_threshold=store.default_low_stock_threshold,
            )
            db.add(inventory)
        else:
            if inventory.quantity + payload.quantity > MAX_INT32:
                raise HTTPException(
                    status_code=422,
                    detail="Tồn kho sau khi nhập vượt quá giới hạn cho phép.",
                )
            inventory.quantity += payload.quantity
            inventory.cost_price = unit_cost
            inventory.custom_name = product_name if product_name != product.original_name else None
            if payload.selling_price is not None:
                inventory.selling_price = payload.selling_price

        receipt = ManualPurchaseReceipt(
            store_id=current_user.store_id,
            product_id=product.id,
            supplier_name=supplier_name,
            quantity=payload.quantity,
            unit_cost=unit_cost,
            total_amount=total_amount,
            recorded_by=current_user.id,
            received_at=datetime.now(timezone.utc),
            note=payload.note.strip() if payload.note else None,
        )
        db.add(receipt)
        if isinstance(db, AsyncSession):
            await db.flush()
            notification_service = NotificationService(
                notification_repo=NotificationRepository(db),
                user_repo=UserRepository(db),
            )
            await notification_service.sync_low_stock_state(
                store_id=current_user.store_id,
                inventory=inventory,
                product_name=inventory.custom_name or product.original_name,
            )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Xung đột dữ liệu khi ghi nhận nhập kho, vui lòng thử lại.",
        ) from exc
    await db.refresh(receipt)

    return ManualImportResponse(
        id=receipt.id,
        order_code=f"MANUAL-{receipt.id.hex[:12].upper()}",
        supplier_name=receipt.supplier_name,
        product_id=product.id,
        barcode=product.barcode,
        product_name=inventory.custom_name or product.original_name,
        quantity=receipt.quantity,
        unit_price=receipt.unit_cost,
        subtotal=receipt.total_amount,
        total_amount=receipt.total_amount,
        note=receipt.note,
        created_at=receipt.received_at,
        received_at=receipt.received_at,
    )


@router.patch("/{product_id}", response_model=InventoryListItem)
async def update_inventory_item(
    product_id: uuid.UUID,
    payload: InventoryUpdateRequest,
    current_user: User = Depends(require_store_owner),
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
        if next_quantity > MAX_INT32:
            raise HTTPException(status_code=422, detail="Tồn kho sau điều chỉnh vượt quá giới hạn cho phép.")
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
    stock_or_threshold_changed = payload.quantity is not None or payload.min_stock_alert is not None
    if stock_or_threshold_changed:
        notification_service = NotificationService(
            notification_repo=NotificationRepository(db),
            user_repo=UserRepository(db),
        )
        await notification_service.sync_low_stock_state(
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
    current_user: User = Depends(require_owner),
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
    current_user: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> StoreCategoryItem:
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Tên danh mục không được để trống.")
    if await db.scalar(select(StoreCategory.id).where(StoreCategory.store_id == current_user.store_id, func.lower(StoreCategory.name) == name.lower())):
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại.")
    category = StoreCategory(store_id=current_user.store_id, name=name)
    db.add(category)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại.") from exc
    await db.refresh(category)
    return StoreCategoryItem(id=category.id, name=category.name, product_count=0)


@router.patch("/categories/{category_id}", response_model=StoreCategoryItem)
async def rename_store_category(
    category_id: uuid.UUID,
    payload: StoreCategoryUpdateRequest,
    current_user: User = Depends(require_owner),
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
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại.") from exc
    return StoreCategoryItem(id=category.id, name=category.name, product_count=count)


@router.delete("/categories/{category_id}", status_code=204)
async def delete_store_category(
    category_id: uuid.UUID,
    current_user: User = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> None:
    category = await db.scalar(select(StoreCategory).where(StoreCategory.id == category_id, StoreCategory.store_id == current_user.store_id))
    if category is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục.")
    count = await db.scalar(select(func.count(StoreInventory.id)).where(StoreInventory.store_id == current_user.store_id, StoreInventory.store_category_id == category_id)) or 0
    if count:
        raise HTTPException(status_code=409, detail="Không thể xóa danh mục đang có sản phẩm. Hãy gỡ danh mục khỏi các sản phẩm trước.")
    mapping_count = await db.scalar(
        select(func.count(CategoryMappingRequest.id)).where(
            CategoryMappingRequest.store_category_id == category_id
        )
    ) or 0
    if mapping_count:
        raise HTTPException(
            status_code=409,
            detail="Không thể xóa danh mục đang có yêu cầu ánh xạ danh mục.",
        )
    try:
        await db.delete(category)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Không thể xóa danh mục đang được sử dụng.",
        ) from exc


@router.get("", response_model=InventoryListResponse)
async def get_inventory(
    search: str = Query(default="", max_length=100),
    category: str = Query(default="", max_length=100),
    low_stock_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    current_user: User = Depends(require_store_owner),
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
    low_stock_count = critical_count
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
        if low_stock_only and item.quantity > item.low_stock_threshold:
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
    current_user: User = Depends(require_grocery_user),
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
