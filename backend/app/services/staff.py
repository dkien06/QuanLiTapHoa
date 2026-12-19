from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError

from app.core.security import get_password_hash
from app.models.enums import UserRole
from app.models.user import User
from app.repository.user import UserRepository
from app.schemas.staff import (
    StaffCreateRequest,
    StaffItemResponse,
    StaffListResponse,
    StaffUpdateRequest,
)


class StaffService:
    def __init__(self, user_repo: UserRepository):
        self.user_repo = user_repo

    @staticmethod
    def _ensure_owner(user: User) -> None:
        if user.role != UserRole.OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ chủ cửa hàng/xưởng mới có quyền quản lý nhân viên.",
            )

    async def list_staff(self, owner: User) -> StaffListResponse:
        self._ensure_owner(owner)
        staff_members = await self.user_repo.list_staff_by_store(owner.store_id)
        items = [StaffItemResponse.model_validate(member) for member in staff_members]
        return StaffListResponse(items=items, total=len(items))

    async def create_staff(self, owner: User, data: StaffCreateRequest) -> User:
        self._ensure_owner(owner)

        existing = await self.user_repo.get_user_by_name(data.username)
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Tên đăng nhập đã được sử dụng.",
            )

        staff_user = User(
            store_id=owner.store_id,
            username=data.username,
            password_hash=get_password_hash(data.password),
            full_name=data.full_name,
            phone=data.phone,
            role=UserRole.STAFF,
            is_active=True,
        )

        try:
            created = await self.user_repo.create_user(staff_user)
            await self.user_repo.db.commit()
        except IntegrityError as exc:
            await self.user_repo.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Tên đăng nhập đã được sử dụng.",
            ) from exc
        return created

    async def update_staff(
        self,
        owner: User,
        staff_id: UUID,
        data: StaffUpdateRequest,
    ) -> User:
        self._ensure_owner(owner)

        staff = await self.user_repo.get_staff_by_id(owner.store_id, staff_id)
        if staff is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy nhân viên thuộc cửa hàng/xưởng này.",
            )

        updates = {}
        if "full_name" in data.model_fields_set:
            if data.full_name is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Họ và tên nhân viên không được để trống.",
                )
            updates["full_name"] = data.full_name

        if "phone" in data.model_fields_set:
            updates["phone"] = data.phone

        if "is_active" in data.model_fields_set:
            if data.is_active is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Trạng thái hoạt động không hợp lệ.",
                )
            updates["is_active"] = data.is_active

        if "password" in data.model_fields_set and data.password is not None:
            updates["password_hash"] = get_password_hash(data.password)

        if updates:
            staff = await self.user_repo.update_user(staff, **updates)
            await self.user_repo.db.commit()

        return staff
