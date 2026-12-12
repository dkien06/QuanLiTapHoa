from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_owner
from app.models.user import User
from app.repository.store import StoreRepository
from app.repository.user import UserRepository
from app.schemas.auth import UserResponse
from app.schemas.settings import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    ProfileUpdateRequest,
    StoreSettingsResponse,
    StoreSettingsUpdateRequest,
)
from app.services.settings import SettingsService

router = APIRouter(prefix="/settings", tags=["Settings"])


async def get_settings_service(
    db: AsyncSession = Depends(get_db),
) -> SettingsService:
    return SettingsService(
        user_repo=UserRepository(db),
        store_repo=StoreRepository(db),
    )


@router.get("/profile", response_model=UserResponse)
async def get_profile(
    current_user: User = Depends(get_current_user),
    settings_service: SettingsService = Depends(get_settings_service),
):
    return await settings_service.get_profile(current_user)


@router.patch("/profile", response_model=UserResponse)
async def update_profile(
    data: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    settings_service: SettingsService = Depends(get_settings_service),
):
    return await settings_service.update_profile(current_user, data)


@router.post("/change-password", response_model=ChangePasswordResponse)
async def change_password(
    data: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    settings_service: SettingsService = Depends(get_settings_service),
):
    return await settings_service.change_password(current_user, data)


@router.get("/store", response_model=StoreSettingsResponse)
async def get_store_settings(
    current_user: User = Depends(get_current_user),
    settings_service: SettingsService = Depends(get_settings_service),
):
    return await settings_service.get_store_settings(current_user)


@router.patch("/store", response_model=StoreSettingsResponse)
async def update_store_settings(
    data: StoreSettingsUpdateRequest,
    current_owner: User = Depends(require_owner),
    settings_service: SettingsService = Depends(get_settings_service),
):
    return await settings_service.update_store_settings(current_owner, data)
