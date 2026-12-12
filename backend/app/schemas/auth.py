from datetime import datetime
from typing import Optional
from uuid import UUID
    
from pydantic import BaseModel, ConfigDict, Field
    
from app.models.enums import UserRole, StoreType


"""
Schemas cho đăng nhập
"""
class UserLogin(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, description="Tên đăng nhập")
    password: str = Field(..., min_length=6, description="Mật khẩu thô")

"""
Shemas cho token
"""
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenPayload(BaseModel):
    sub: Optional[str] = None       # Lưu user_id (dạng chuỗi UUID)
    store_id: Optional[str] = None  # Lưu store_id của người dùng
    role: Optional[str] = None      # Vai trò (OWNER / STAFF)

class StoreResponse(BaseModel):
    id: UUID
    name: str
    store_type: StoreType
    phone: Optional[str] = None
    address: Optional[str] = None
    default_low_stock_threshold: int = 30

    model_config = ConfigDict(from_attributes=True)


class UserResponse(BaseModel):
    """
    Schema trả về thông tin người dùng (cho /auth/me hoặc sau khi login).
    Tuyệt đối KHÔNG trả về password_hash.
    """
    id: UUID
    store_id: UUID
    username: str
    full_name: str
    phone: Optional[str] = None
    role: UserRole
    is_active: bool
    created_at: datetime
    store: Optional[StoreResponse] = None

    # Cấu hình Pydantic v2 cho phép đọc trực tiếp từ SQLAlchemy Model
    model_config = ConfigDict(from_attributes=True)

"""
schemas cho tạo tài khoản mới
"""

class RegisterOwnerRequest(BaseModel):
    store_name: str = Field(..., min_length=2, max_length=150, description="Ten cua hang")
    store_type: StoreType = Field(default=StoreType.GROCERY, description="Loai cua hang")
    store_address: Optional[str] = Field(None, description="Dia chi")
    store_phone: Optional[str] = Field(None, description= "SDT cua hang")

    username: str = Field(..., min_length=3, max_length=50, description="Tên đăng nhập")
    password: str = Field(..., min_length=6, description="Mật khẩu")
    full_name: str = Field(..., min_length=2, max_length=100, description="Họ và tên chủ quán")
    phone: Optional[str] = Field(None, description="SĐT chủ quán")

class StaffCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, description="Tên đăng nhập")
    password: str = Field(..., min_length=6, description="Mật khẩu")
    full_name: str = Field(..., min_length=2, max_length=100, description="Họ và tên nhan vien")
    phone: Optional[str] = Field(None, description="SĐT nhan vien")

class StaffResponse(BaseModel):
    """
    Schema trả về thông tin nhân viên sau khi tạo hoặc khi lấy danh sách nhân viên.
    Tuyệt đối không trả về password_hash.
    """
    id: UUID
    store_id: UUID
    username: str
    full_name: str
    phone: Optional[str] = None
    role: UserRole
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)