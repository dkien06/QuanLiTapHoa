import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_grocery_owner, resolve_user_store
from app.models.enums import PurchaseOrderStatus, StoreType, UserRole
from app.models.inventory import StoreInventory
from app.models.order import PurchaseOrder, PurchaseOrderItem
from app.models.product import Product
from app.models.store import Store
from app.models.user import User
from app.repository.notification import NotificationRepository
from app.repository.user import UserRepository
from app.schemas.purchase_order import (
    OrderSupplierResponse,
    PurchaseOrderCreateRequest,
    PurchaseOrderItemResponse,
    PurchaseOrderResponse,
    PurchaseOrderStatusRequest,
    SupplierCatalogLineResponse,
)
from app.services.notification import NotificationService

router = APIRouter(prefix="/purchase-orders", tags=["Purchase Orders"])

MAX_INT32 = 2_147_483_647
MAX_MONEY = Decimal("999999999999.99")


def _notification_service(db: AsyncSession) -> NotificationService:
    return NotificationService(
        notification_repo=NotificationRepository(db),
        user_repo=UserRepository(db),
    )

STATUS_LABELS = {
    PurchaseOrderStatus.PENDING: "Cần xác nhận",
    PurchaseOrderStatus.CONFIRMED: "Cần lấy hàng",
    PurchaseOrderStatus.SHIPPING: "Đang giao hàng",
    PurchaseOrderStatus.RECEIVED: "Đã giao thành công",
    PurchaseOrderStatus.CANCELLED: "Đã hủy",
}


def _order_query():
    return select(PurchaseOrder).options(
        selectinload(PurchaseOrder.items).joinedload(PurchaseOrderItem.product),
        joinedload(PurchaseOrder.grocery_store),
        joinedload(PurchaseOrder.supplier_store),
    )


def _as_response(order: PurchaseOrder) -> PurchaseOrderResponse:
    return PurchaseOrderResponse(
        id=order.id,
        order_code=f"PO-{order.id.hex[:8].upper()}",
        status=order.status,
        status_label=STATUS_LABELS[order.status],
        supplier_id=order.supplier_store_id,
        supplier_name=order.supplier_store.name,
        supplier_phone=order.supplier_store.phone,
        supplier_address=order.supplier_store.address,
        retailer_name=order.grocery_store.name,
        retailer_phone=order.grocery_store.phone,
        items=[
            PurchaseOrderItemResponse(
                product_id=item.product_id,
                barcode=item.product.barcode,
                name=item.product.original_name,
                quantity=item.quantity,
                unit_price=item.unit_price,
                subtotal=item.unit_price * item.quantity,
            )
            for item in order.items
        ],
        total_amount=order.total_amount,
        note=order.note,
        cancellation_reason=order.cancellation_reason,
        created_at=order.created_at,
        received_at=order.received_at,
    )


async def _store_type(user: User, db: AsyncSession) -> StoreType:
    store = await resolve_user_store(user, db)
    if store is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy cửa hàng.")
    return store.store_type


@router.get("/suppliers", response_model=list[OrderSupplierResponse])
async def list_order_suppliers(
    current_user: User = Depends(require_grocery_owner),
    db: AsyncSession = Depends(get_db),
) -> list[OrderSupplierResponse]:
    if await _store_type(current_user, db) != StoreType.GROCERY:
        raise HTTPException(status_code=403, detail="Chỉ cửa hàng mới được đặt hàng từ xưởng.")

    result = await db.execute(
        select(Store)
        .where(Store.store_type == StoreType.SUPPLIER)
        .order_by(Store.name)
    )
    suppliers = result.scalars().all()
    supplier_ids = [supplier.id for supplier in suppliers]
    catalog_by_supplier: dict[uuid.UUID, list[StoreInventory]] = {sid: [] for sid in supplier_ids}
    if supplier_ids:
        inventory_result = await db.execute(
            select(StoreInventory)
            .options(
                joinedload(StoreInventory.product).joinedload(Product.category),
            )
            .where(StoreInventory.store_id.in_(supplier_ids), StoreInventory.quantity > 0)
            .order_by(StoreInventory.updated_at.desc())
        )
        for item in inventory_result.unique().scalars().all():
            catalog_by_supplier[item.store_id].append(item)

    responses = []
    for supplier in suppliers:
        catalog = catalog_by_supplier.get(supplier.id, [])
        responses.append(OrderSupplierResponse(
            id=supplier.id,
            name=supplier.name,
            code=str(supplier.id).replace("-", "")[:8].upper(),
            phone=supplier.phone,
            address=supplier.address,
            catalog=[SupplierCatalogLineResponse(
                product_id=item.product_id,
                barcode=item.product.barcode,
                name=item.custom_name or item.product.original_name,
                wholesale_price=item.selling_price,
                category_name=item.product.category.name if item.product.category else None,
                image_url=item.product.image_url,
                available_quantity=item.quantity,
            ) for item in catalog],
        ))
    return responses


@router.get("", response_model=list[PurchaseOrderResponse])
async def list_purchase_orders(
    order_status: PurchaseOrderStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PurchaseOrderResponse]:
    store_type = await _store_type(current_user, db)
    stmt = _order_query()
    if store_type == StoreType.SUPPLIER:
        stmt = stmt.where(PurchaseOrder.supplier_store_id == current_user.store_id)
        if current_user.role != UserRole.OWNER:
            staff_allowed = {PurchaseOrderStatus.CONFIRMED, PurchaseOrderStatus.SHIPPING}
            if order_status is not None:
                if order_status not in staff_allowed:
                    return []
                stmt = stmt.where(PurchaseOrder.status == order_status)
            else:
                stmt = stmt.where(
                    PurchaseOrder.status.in_(
                        [PurchaseOrderStatus.CONFIRMED, PurchaseOrderStatus.SHIPPING]
                    )
                )
        elif order_status is not None:
            stmt = stmt.where(PurchaseOrder.status == order_status)
    else:
        stmt = stmt.where(PurchaseOrder.grocery_store_id == current_user.store_id)
        if current_user.role != UserRole.OWNER:
            if order_status is not None and order_status != PurchaseOrderStatus.SHIPPING:
                return []
            stmt = stmt.where(PurchaseOrder.status == PurchaseOrderStatus.SHIPPING)
        elif order_status is not None:
            stmt = stmt.where(PurchaseOrder.status == order_status)
    stmt = stmt.order_by(PurchaseOrder.created_at.desc())
    orders = (await db.execute(stmt)).unique().scalars().all()
    return [_as_response(order) for order in orders]


@router.post("", response_model=PurchaseOrderResponse, status_code=status.HTTP_201_CREATED)
async def create_purchase_order(
    payload: PurchaseOrderCreateRequest,
    current_user: User = Depends(require_grocery_owner),
    db: AsyncSession = Depends(get_db),
) -> PurchaseOrderResponse:
    if await _store_type(current_user, db) != StoreType.GROCERY:
        raise HTTPException(status_code=403, detail="Chỉ cửa hàng mới được tạo đơn đặt hàng.")

    supplier = await db.get(Store, payload.supplier_id)
    if supplier is None or supplier.store_type != StoreType.SUPPLIER:
        raise HTTPException(status_code=404, detail="Không tìm thấy xưởng cung cấp.")

    product_ids = [line.product_id for line in payload.items]
    if len(product_ids) != len(set(product_ids)):
        raise HTTPException(status_code=422, detail="Mỗi sản phẩm chỉ được xuất hiện một lần trong đơn.")

    inventory_result = await db.execute(
        select(StoreInventory)
        .options(joinedload(StoreInventory.product))
        .where(StoreInventory.store_id == supplier.id, StoreInventory.product_id.in_(sorted(product_ids)))
        .order_by(StoreInventory.product_id)
        .with_for_update(of=StoreInventory)
    )
    inventory_by_product = {item.product_id: item for item in inventory_result.unique().scalars().all()}
    missing = [str(product_id) for product_id in product_ids if product_id not in inventory_by_product]
    if missing:
        raise HTTPException(status_code=422, detail="Một hoặc nhiều sản phẩm không còn trong danh mục xưởng.")

    order = PurchaseOrder(
        grocery_store_id=current_user.store_id,
        supplier_store_id=supplier.id,
        created_by=current_user.id,
        status=PurchaseOrderStatus.PENDING,
        note=payload.note.strip() if payload.note and payload.note.strip() else None,
    )
    db.add(order)
    total = Decimal("0")
    for line in payload.items:
        inventory = inventory_by_product[line.product_id]
        if line.quantity > inventory.quantity:
            raise HTTPException(status_code=422, detail=f"Tồn kho xưởng không đủ cho {inventory.product.original_name}.")
        unit_price = inventory.selling_price
        total += unit_price * line.quantity
        if total > MAX_MONEY:
            raise HTTPException(
                status_code=422,
                detail="Tổng giá trị đơn hàng vượt quá giới hạn cho phép.",
            )
        order.items.append(PurchaseOrderItem(
            product_id=line.product_id,
            quantity=line.quantity,
            unit_price=unit_price,
        ))
    order.total_amount = total
    await db.flush()

    grocery_store = await db.get(Store, current_user.store_id)
    await _notification_service(db).notify_purchase_order_event(
        order=order,
        target_status=PurchaseOrderStatus.PENDING,
        actor=current_user,
        grocery_store_name=grocery_store.name if grocery_store else None,
        supplier_store_name=supplier.name,
    )
    await db.commit()

    created = (await db.execute(_order_query().where(PurchaseOrder.id == order.id))).unique().scalar_one()
    return _as_response(created)


@router.patch("/{order_id}/status", response_model=PurchaseOrderResponse)
async def update_purchase_order_status(
    order_id: uuid.UUID,
    payload: PurchaseOrderStatusRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PurchaseOrderResponse:
    store_type = await _store_type(current_user, db)
    stmt = select(PurchaseOrder).where(PurchaseOrder.id == order_id).with_for_update()
    if store_type == StoreType.SUPPLIER:
        stmt = stmt.where(PurchaseOrder.supplier_store_id == current_user.store_id)
    else:
        stmt = stmt.where(PurchaseOrder.grocery_store_id == current_user.store_id)
    order = await db.scalar(stmt)
    if order is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn hàng.")

    previous = order.status
    target = payload.status
    supplier_action = store_type == StoreType.SUPPLIER

    if supplier_action and current_user.role != UserRole.OWNER:
        if previous == PurchaseOrderStatus.PENDING or target in {
            PurchaseOrderStatus.CONFIRMED,
            PurchaseOrderStatus.CANCELLED,
        }:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ chủ xưởng mới được xác nhận hoặc hủy đơn hàng.",
            )

    allowed = (
        supplier_action and (
            (previous == PurchaseOrderStatus.PENDING and target in {PurchaseOrderStatus.CONFIRMED, PurchaseOrderStatus.CANCELLED})
            or (previous == PurchaseOrderStatus.CONFIRMED and target == PurchaseOrderStatus.SHIPPING)
        )
    ) or (
        store_type == StoreType.GROCERY
        and previous == PurchaseOrderStatus.SHIPPING
        and target == PurchaseOrderStatus.RECEIVED
    )
    if not allowed:
        raise HTTPException(status_code=409, detail="Không thể chuyển đơn sang trạng thái này.")

    item_result = await db.execute(
        select(PurchaseOrderItem)
        .where(PurchaseOrderItem.purchase_order_id == order.id)
        .order_by(PurchaseOrderItem.product_id)
    )
    order_items = item_result.scalars().all()

    supplier_low_stock_targets: list[tuple[StoreInventory, str]] = []

    if supplier_action and target in {PurchaseOrderStatus.CONFIRMED, PurchaseOrderStatus.SHIPPING}:
        for line in order_items:
            inventory = await db.scalar(
                select(StoreInventory)
                .options(joinedload(StoreInventory.product))
                .where(
                    StoreInventory.store_id == order.supplier_store_id,
                    StoreInventory.product_id == line.product_id,
                )
                .with_for_update(of=StoreInventory)
            )
            if inventory is None or inventory.quantity < line.quantity:
                product = await db.get(Product, line.product_id)
                name = product.original_name if product else "sản phẩm"
                raise HTTPException(status_code=409, detail=f"Tồn kho xưởng không đủ cho {name}.")
            if target == PurchaseOrderStatus.SHIPPING:
                inventory.quantity -= line.quantity
                if inventory.quantity <= inventory.low_stock_threshold:
                    prod_name = inventory.custom_name or (
                        inventory.product.original_name if inventory.product else "Sản phẩm"
                    )
                    supplier_low_stock_targets.append((inventory, prod_name))

    grocery_store = await db.get(Store, order.grocery_store_id)
    supplier_store = await db.get(Store, order.supplier_store_id)

    grocery_low_stock_targets: list[tuple[StoreInventory, str]] = []
    created_new_grocery_inventory = False
    if store_type == StoreType.GROCERY and target == PurchaseOrderStatus.RECEIVED:
        default_threshold = (
            grocery_store.default_low_stock_threshold
            if grocery_store is not None
            else 30
        )
        for line in order_items:
            inventory = await db.scalar(
                select(StoreInventory)
                .where(
                    StoreInventory.store_id == order.grocery_store_id,
                    StoreInventory.product_id == line.product_id,
                )
                .with_for_update()
            )
            if inventory is None:
                inventory = StoreInventory(
                    store_id=order.grocery_store_id,
                    product_id=line.product_id,
                    quantity=0,
                    cost_price=line.unit_price,
                    selling_price=line.unit_price,
                    low_stock_threshold=default_threshold,
                )
                db.add(inventory)
                created_new_grocery_inventory = True
            if inventory.quantity + line.quantity > MAX_INT32:
                raise HTTPException(
                    status_code=422,
                    detail="Tồn kho sau khi nhận hàng vượt quá giới hạn cho phép.",
                )
            inventory.quantity += line.quantity
            inventory.cost_price = line.unit_price
            prod_name = inventory.custom_name or "Sản phẩm"
            if inventory.quantity <= inventory.low_stock_threshold:
                product = await db.get(Product, line.product_id)
                if product is not None:
                    prod_name = inventory.custom_name or product.original_name
            grocery_low_stock_targets.append((inventory, prod_name))

    order.status = target
    if target == PurchaseOrderStatus.RECEIVED:
        order.received_at = datetime.now(timezone.utc)
    if target == PurchaseOrderStatus.CANCELLED:
        order.cancellation_reason = payload.reason.strip() if payload.reason and payload.reason.strip() else None

    try:
        if created_new_grocery_inventory and isinstance(db, AsyncSession):
            await db.flush()

        noti_service = _notification_service(db)
        await noti_service.notify_purchase_order_event(
            order=order,
            target_status=target,
            actor=current_user,
            grocery_store_name=grocery_store.name if grocery_store else None,
            supplier_store_name=supplier_store.name if supplier_store else None,
        )
        for inv, prod_name in supplier_low_stock_targets:
            await noti_service.notify_low_stock(
                store_id=order.supplier_store_id,
                inventory=inv,
                product_name=prod_name,
            )
        sync_fn = getattr(noti_service, "sync_low_stock_state", None)
        if callable(sync_fn):
            for inv, prod_name in grocery_low_stock_targets:
                await sync_fn(
                    store_id=order.grocery_store_id,
                    inventory=inv,
                    product_name=prod_name,
                )

        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Xung đột dữ liệu khi cập nhật trạng thái đơn hàng, vui lòng thử lại.",
        ) from exc
    updated = (await db.execute(_order_query().where(PurchaseOrder.id == order.id))).unique().scalar_one()
    return _as_response(updated)
