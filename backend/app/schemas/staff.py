from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import UserRole
from app.schemas.auth import _validate_password_bytes


class StaffCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, description="Tên đăng nhập nhân viên")
    password: str = Field(..., min_length=6, max_length=72, description="Mật khẩu đăng nhập")
    full_name: str = Field(..., min_length=2, max_length=100, description="Họ và tên nhân viên")
    phone: Optional[str] = Field(default=None, max_length=20, description="Số điện thoại nhân viên")

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        return _validate_password_bytes(value)

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3 or len(cleaned) > 50:
            raise ValueError("Tên đăng nhập phải có từ 3 đến 50 ký tự.")
        if any(ch.isspace() for ch in cleaned):
            raise ValueError("Tên đăng nhập không được chứa khoảng trắng.")
        return cleaned

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Họ và tên phải có ít nhất 2 ký tự.")
        if len(cleaned) > 100:
            raise ValueError("Họ và tên không được vượt quá 100 ký tự.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class StaffUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=100, description="Họ và tên mới")
    phone: Optional[str] = Field(default=None, max_length=20, description="Số điện thoại mới")
    is_active: Optional[bool] = Field(default=None, description="Trạng thái hoạt động (khóa / mở khóa)")
    password: Optional[str] = Field(default=None, min_length=6, max_length=72, description="Mật khẩu đặt lại")

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_password_bytes(value)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Họ và tên phải có ít nhất 2 ký tự.")
        if len(cleaned) > 100:
            raise ValueError("Họ và tên không được vượt quá 100 ký tự.")
        return cleaned

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class StaffItemResponse(BaseModel):
    """Thông tin nhân viên trả ra API (tuyệt đối không trả về password_hash)."""

    id: UUID
    store_id: UUID
    username: str
    full_name: str
    phone: Optional[str] = None
    role: UserRole
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StaffListResponse(BaseModel):
    items: List[StaffItemResponse]
    total: int
