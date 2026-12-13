from fastapi import APIRouter, Depends, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
import uuid
from datetime import datetime
from typing import Optional
from app.core.database import get_db
from app.core.dependencies import require_grocery_owner, require_grocery_user
from app.models.user import User
from app.repository.notification import NotificationRepository
from app.repository.order import OrderRepository
from app.repository.user import UserRepository
from app.services.notification import NotificationService
from app.services.order import OrderService
from app.schemas.order import CheckoutRequest, OrderResponse, OrderHistoryListResponse, OrderHistoryItemResponse

router = APIRouter(prefix="/orders", tags=["Orders & POS Checkout"])

async def get_order_service(db: AsyncSession = Depends(get_db)) -> OrderService:
    order_repo = OrderRepository(db)
    notification_service = NotificationService(
        notification_repo=NotificationRepository(db),
        user_repo=UserRepository(db),
    )
    return OrderService(order_repo, notification_service)

@router.post("/checkout", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def checkout_order(
    data: CheckoutRequest,
    current_user: User = Depends(require_grocery_user),
    order_service: OrderService = Depends(get_order_service)
):
    return await order_service.checkout(current_user, data)


@router.get("", response_model=OrderHistoryListResponse)
async def get_orders(
    page: int = Query(default=1, ge=1, description="Số trang"),
    page_size: int = Query(default=10, ge=1, le=100,
    description="Số đơn mỗi trang"),
    start_date: Optional[datetime] = Query(default=None,
    description="Lọc từ ngày (ISO 8601)"),
    end_date: Optional[datetime] = Query(default=None,
    description="Lọc đến ngày (ISO 8601)"),
    current_user: User = Depends(require_grocery_owner),
    order_service: OrderService = Depends(get_order_service),
):
    """Lấy danh sách lịch sử đơn hàng bán lẻ có phân trang"""
    return await order_service.get_order_history(
        current_user=current_user,
        page=page,
        page_size=page_size,
        start_date=start_date,
        end_date=end_date,
    )

@router.get("/{order_id}", response_model=OrderHistoryItemResponse)
async def get_order_detail(
    order_id: uuid.UUID,
    current_user: User = Depends(require_grocery_owner),
    order_service: OrderService = Depends(get_order_service),
):
    """Lấy chi tiết 1 đơn hàng theo ID (để xem hóa đơn / in
    lại bill)"""
    return await order_service.get_order_detail(
        current_user=current_user,
        order_id=order_id,
    )