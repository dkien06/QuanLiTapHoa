from decimal import Decimal
from typing import List, Optional
from fastapi import HTTPException, status
import math
import uuid
from datetime import datetime
from app.models.enums import NotificationType
from app.models.order import SalesOrder, SalesOrderItem
from app.models.notification import Notification
from app.models.user import User
from app.repository.order import OrderRepository
from app.schemas.order import (
    CheckoutRequest,
    OrderResponse,
    OrderItemResponse,
    OrderHistoryItemResponse,
    OrderHistoryListResponse,
    OrderItemHistoryResponse
)

class OrderService:
    def __init__(self, order_repo: OrderRepository):
        self.order_repo = order_repo

    async def checkout(
        self, current_user: User, data: CheckoutRequest
    ) -> OrderResponse:
        store_id = current_user.store_id
        subtotal_amount = Decimal("0.00")
        order_items: List[SalesOrderItem] = []
        low_stock_notis: List[Notification]= []

        sales_order = SalesOrder(
            store_id = store_id,
            cashier_id=current_user.id,
            total_amount=Decimal("0.00"), #Tạm thời để 0, tính xong sẽ gán lại
            discount_amount=Decimal("0.00"),
            payment_method = data.payment_method
        )

        self.order_repo.add_order(sales_order)
        await self.order_repo.db.flush()

        for item in data.items:
            inventory = await self.order_repo.get_inventory_for_update(store_id, item.product_id)

            if not inventory:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Sản phẩm ID '{item.product_id}' không có trong kho cửa hàng.",
                )

            product_name = inventory.custom_name or inventory.product.original_name

            if inventory.quantity < item.quantity:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Mặt hàng '{product_name}' không đủ số lượng tồn (Hiện còn: {inventory.quantity}, Yêu cầu: {item.quantity}).",
                )

            unit_price = inventory.selling_price
            unit_cost = inventory.cost_price
            subtotal_amount += unit_price * item.quantity

            sales_order_item = SalesOrderItem(
                sales_order_id = sales_order.id,
                product_id = item.product_id,
                quantity = item.quantity,
                unit_price = unit_price,
                unit_cost = unit_cost,
            )

            order_items.append(sales_order_item)

            inventory.quantity -= item.quantity

            if (inventory.quantity <= inventory.low_stock_threshold):
                noti = Notification(
                    user_id = current_user.id,
                    type=NotificationType.LOW_STOCK,
                    title="Cảnh báo sắp hết hàng",
                    content=f"Sản phẩm '{product_name}' chỉ còn {inventory.quantity} món trong kho (Ngưỡng báo: {inventory.low_stock_threshold}).",
                    store_inventory_id=inventory.id,
                )
                low_stock_notis.append(noti)

        if data.discount_amount > subtotal_amount:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Mức giảm giá không được lớn hơn tổng tiền hàng.",
            )

        sales_order.discount_amount = data.discount_amount
        sales_order.total_amount = subtotal_amount - data.discount_amount
        self.order_repo.add_order_items(order_items)

        if low_stock_notis:
            self.order_repo.add_notifications(low_stock_notis)

        await self.order_repo.db.commit()
        await self.order_repo.db.refresh(sales_order)

        return OrderResponse(
            id=sales_order.id,
            store_id=sales_order.store_id,
            cashier_id=sales_order.cashier_id,
            total_amount=sales_order.total_amount,
            discount_amount=sales_order.discount_amount,
            payment_method=sales_order.payment_method,
            created_at=sales_order.created_at,
            items=[
                OrderItemResponse(
                    product_id=it.product_id,
                    quantity=it.quantity,
                    unit_price=it.unit_price,
                    unit_cost=it.unit_cost,
                )
                for it in order_items
            ],
        )

    def _map_order_response(self, order: SalesOrder) -> OrderHistoryItemResponse:
        #helper map tu model salesorder sang orderHistoryItemResponse
        items_response = []
        for it in order.items:
            prod_name = it.product.original_name if it.product else "Sản phẩm không xác định"
            prod_barcode = it.product.barcode if it.product else ""
            subtotal = it.unit_price * it.quantity

            items_response.append(
                OrderItemHistoryResponse(
                    product_id=it.product_id,
                    product_name=prod_name,
                    barcode=prod_barcode,
                    quantity=it.quantity,
                    unit_price=it.unit_price,
                    subtotal=subtotal
                )
            )
        cashier_name = order.cashier.full_name if order.cashier else None

        return OrderHistoryItemResponse(
            id=order.id,
            cashier_id=order.cashier_id,
            cashier_name=cashier_name,
            total_amount=order.total_amount,
            discount_amount=order.discount_amount,
            payment_method=order.payment_method,
            created_at=order.created_at,
            items=items_response,
        )

    async def get_order_history(
        self,
        current_user: User,
        page: int = 1,
        page_size: int = 10,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None
    ) -> OrderHistoryListResponse:
        orders, total = await self.order_repo.get_orders_by_store(
            store_id=current_user.store_id,
            page=page,
            page_size=page_size,
            start_date=start_date,
            end_date=end_date,
        )

        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

        items = [self._map_order_response(o) for o in orders]

        return OrderHistoryListResponse(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages
        )

    async def get_order_detail(
        self, current_user: User, order_id: uuid.UUID
    ) -> OrderHistoryItemResponse:
        order = await self.order_repo.get_order_by_id(
            store_id=current_user.store_id, order_id=order_id
        )
        if not order:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy đơn hàng trong cửa hàng này.",
            )
        return self._map_order_response(order)

# Khi đã tách InventoryRepository và NotificationRepository ở tầng Repository, 
# bạn cập nhật OrderService như sau:
#
# 1. CẬP NHẬT HÀM __INIT__:
#    def __init__(
#        self, 
#        order_repo: OrderRepository,
#        inventory_repo: InventoryRepository,
#        notification_repo: NotificationRepository
#    ):
#        self.order_repo = order_repo
#        self.inventory_repo = inventory_repo
#        self.notification_repo = notification_repo
#
# 2. ĐỔI CÁC LỜI GỌI HÀM TRONG CHECKOUT:
#    - `self.order_repo.get_inventory_for_update(...)` 
#      -> thành: `self.inventory_repo.get_by_product_id(...)`
#    - `self.order_repo.add_notifications(low_stock_notis)` 
#      -> thành: `self.notification_repo.add_notifications(low_stock_notis)`
#
# 3. TRANSACTION VẪN AN TOÀN:
#    Vì cả 3 repo đều nhận chung 1 AsyncSession từ get_db(), nên lệnh 
#    `await self.order_repo.db.commit()` vẫn sẽ commit chung cho cả 3 bảng!
#
