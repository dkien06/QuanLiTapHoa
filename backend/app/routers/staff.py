from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_owner
from app.models.user import User
from app.repository.user import UserRepository
from app.schemas.staff import (
    StaffCreateRequest,
    StaffItemResponse,
    StaffListResponse,
    StaffUpdateRequest,
)
from app.services.staff import StaffService

router = APIRouter(prefix="/staff", tags=["Staff Management"])


async def get_staff_service(db: AsyncSession = Depends(get_db)) -> StaffService:
    return StaffService(user_repo=UserRepository(db))


@router.get("", response_model=StaffListResponse)
async def list_staff(
    current_owner: User = Depends(require_owner),
    staff_service: StaffService = Depends(get_staff_service),
) -> StaffListResponse:
    """Lấy danh sách tài khoản nhân viên thuộc cửa hàng/xưởng hiện tại (chỉ OWNER)."""
    return await staff_service.list_staff(current_owner)


@router.post("", response_model=StaffItemResponse, status_code=status.HTTP_201_CREATED)
async def create_staff(
    data: StaffCreateRequest,
    current_owner: User = Depends(require_owner),
    staff_service: StaffService = Depends(get_staff_service),
):
    """Chủ cửa hàng/xưởng tạo tài khoản nhân viên mới (chỉ OWNER)."""
    return await staff_service.create_staff(current_owner, data)


@router.patch("/{staff_id}", response_model=StaffItemResponse)
async def update_staff(
    staff_id: UUID,
    data: StaffUpdateRequest,
    current_owner: User = Depends(require_owner),
    staff_service: StaffService = Depends(get_staff_service),
):
    """Cập nhật họ tên, SĐT, đặt lại mật khẩu hoặc khóa/mở khóa nhân viên (chỉ OWNER)."""
    return await staff_service.update_staff(current_owner, staff_id, data)
