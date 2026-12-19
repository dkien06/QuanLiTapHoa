from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import StoreType
from app.schemas.auth import _validate_password_bytes


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100, description="Họ và tên")
    phone: Optional[str] = Field(default=None, max_length=20, description="Số điện thoại")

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


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=72, description="Mật khẩu hiện tại")
    new_password: str = Field(..., min_length=6, max_length=72, description="Mật khẩu mới")

    @field_validator("current_password", "new_password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        return _validate_password_bytes(value)

    @model_validator(mode="after")
    def validate_password_changed(self) -> "ChangePasswordRequest":
        if self.new_password == self.current_password:
            raise ValueError("Mật khẩu mới phải khác mật khẩu hiện tại.")
        return self


class ChangePasswordResponse(BaseModel):
    message: str


class StoreSettingsResponse(BaseModel):
    id: UUID
    name: str
    store_type: StoreType
    phone: Optional[str] = None
    address: Optional[str] = None
    default_low_stock_threshold: int = 30

    model_config = ConfigDict(from_attributes=True)


class StoreSettingsUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150, description="Tên cửa hàng/xưởng")
    phone: Optional[str] = Field(default=None, max_length=20, description="Số điện thoại cửa hàng/xưởng")
    address: Optional[str] = Field(default=None, max_length=500, description="Địa chỉ cửa hàng/xưởng")
    default_low_stock_threshold: Optional[int] = Field(
        default=None,
        ge=0,
        le=2_147_483_647,
        description="Ngưỡng cảnh báo tồn kho mặc định khi nhập sản phẩm mới",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Tên cửa hàng/xưởng phải có ít nhất 2 ký tự.")
        if len(cleaned) > 150:
            raise ValueError("Tên cửa hàng/xưởng không được vượt quá 150 ký tự.")
        return cleaned

    @field_validator("phone", "address")
    @classmethod
    def normalize_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None
