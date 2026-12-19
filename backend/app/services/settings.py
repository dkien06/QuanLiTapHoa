from fastapi import HTTPException, status

from app.core.security import get_password_hash, verify_password
from app.models.enums import UserRole
from app.models.store import Store
from app.models.user import User
from app.repository.store import StoreRepository
from app.repository.user import UserRepository
from app.schemas.settings import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    ProfileUpdateRequest,
    StoreSettingsUpdateRequest,
)


class SettingsService:
    def __init__(self, user_repo: UserRepository, store_repo: StoreRepository):
        self.user_repo = user_repo
        self.store_repo = store_repo

    async def get_profile(self, current_user: User) -> User:
        return current_user

    async def update_profile(
        self,
        current_user: User,
        data: ProfileUpdateRequest,
    ) -> User:
        current_user.full_name = data.full_name
        if "phone" in data.model_fields_set:
            current_user.phone = data.phone

        await self.user_repo.db.commit()
        return current_user

    async def change_password(
        self,
        current_user: User,
        data: ChangePasswordRequest,
    ) -> ChangePasswordResponse:
        if not verify_password(data.current_password, current_user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mật khẩu hiện tại không chính xác.",
            )

        current_user.password_hash = get_password_hash(data.new_password)
        await self.user_repo.db.commit()
        return ChangePasswordResponse(message="Đổi mật khẩu thành công.")

    async def get_store_settings(self, current_user: User) -> Store:
        store = await self.store_repo.get_by_id(current_user.store_id)
        if store is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy thông tin cửa hàng.",
            )
        return store

    async def update_store_settings(
        self,
        current_user: User,
        data: StoreSettingsUpdateRequest,
    ) -> Store:
        if current_user.role != UserRole.OWNER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ chủ cửa hàng mới có quyền cập nhật cấu hình cửa hàng.",
            )

        store = await self.store_repo.get_by_id(current_user.store_id)
        if store is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy thông tin cửa hàng.",
            )

        updates = {}
        if "name" in data.model_fields_set:
            if data.name is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Tên cửa hàng/xưởng không được để trống.",
                )
            updates["name"] = data.name
        if "phone" in data.model_fields_set:
            updates["phone"] = data.phone
        if "address" in data.model_fields_set:
            updates["address"] = data.address
        if "default_low_stock_threshold" in data.model_fields_set:
            if data.default_low_stock_threshold is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Ngưỡng cảnh báo tồn kho mặc định không được để trống.",
                )
            updates["default_low_stock_threshold"] = data.default_low_stock_threshold

        if updates:
            store = await self.store_repo.update_store(store, **updates)
            await self.store_repo.db.commit()

        return store
