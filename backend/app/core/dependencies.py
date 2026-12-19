import uuid
from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.exc import NoInspectionAvailable
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models.enums import StoreType, UserRole
from app.models.store import Store
from app.models.user import User
from app.repository.user import UserRepository
from app.schemas.auth import TokenPayload

bearer_scheme = HTTPBearer(auto_error=False)
"""
Lấy Bearer token từ Header Authorization: Bearer <token>.
Dùng HTTPBearer giúp Swagger UI (/docs) nhập trực tiếp JWT Token ở nút Authorize.
"""

async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Dependency lấy thông tin User hiện tại từ JWT token gửi lên:
    1. Bóc token từ Header
    2. Giải mã và kiểm tra tính hợp lệ / thời hạn của token
    3. Truy vấn Database xem User có tồn tại và đang hoạt động không
    """

    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Không thể xác thực thông tin đăng nhập",
        headers={"WWW-Authenticate": "Bearer"}
    )

    if credentials is None or not credentials.credentials:
        raise credentials_exception

    token = credentials.credentials

    try:
        payload = jwt.decode(
            token, 
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        user_id_str: str = payload.get("sub")
        if user_id_str is None:
            raise credentials_exception
        
        token_data = TokenPayload(sub=user_id_str)
        user_id = uuid.UUID(token_data.sub) #code thừa nhưng mà để check xem hợp với cái schemas ko

    except jwt.ExpiredSignatureError:
        # Bắt riêng lỗi hết hạn
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token đã hết hạn sử dụng",
            headers={"WWW-Authenticate": "Bearer"}
        )
    except jwt.InvalidTokenError:
        # Bắt riêng lỗi sai chữ ký, token bị sửa đổi bậy bạ
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token không hợp lệ hoặc sai chữ ký",
            headers={"WWW-Authenticate": "Bearer"}
        )
    except ValueError:
        # Bắt lỗi không ép kiểu được sang UUID
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Định dạng ID người dùng trong token không hợp lệ"
        )


    user_repo = UserRepository(db)
    user = await user_repo.get_by_id(user_id)

    if user is None:
        raise credentials_exception

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản này đã bị vô hiệu hóa",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user

async def require_owner(current_user: User = Depends(get_current_user)) -> User:
    """
    Dependency kiểm tra user hiện tại có phải chủ cửa hàng/xưởng hay không.
    Chỉ OWNER mới được phép thực hiện các thao tác quản trị.
    """
    if current_user.role != UserRole.OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ chủ cửa hàng mới có quyền thực hiện thao tác này",
        )

    return current_user


get_current_owner = require_owner


async def resolve_user_store(current_user: User, db: AsyncSession) -> Optional[Store]:
    """Lấy Store an toàn cho cả SQLAlchemy ORM (tránh MissingGreenlet) và SimpleNamespace mock."""
    store = None
    try:
        insp = sa_inspect(current_user)
    except NoInspectionAvailable:
        store = getattr(current_user, "store", None)
    else:
        if "store" not in insp.unloaded:
            store = current_user.store
    if store is None:
        store = await db.get(Store, current_user.store_id)
    return store


async def get_current_store(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Store:
    """Lấy Store tương ứng với current_user (tận dụng relationship đã load sẵn nếu có)."""
    store = await resolve_user_store(current_user, db)
    if store is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy thông tin cửa hàng.",
        )
    return store


def require_store_type(*allowed_types: StoreType, owner_only: bool = False):
    """
    Dependency factory kiểm tra StoreType (và tùy chọn yêu cầu role = OWNER).
    """
    user_dependency = require_owner if owner_only else get_current_user

    async def _dependency(
        current_user: User = Depends(user_dependency),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        store = await resolve_user_store(current_user, db)
        if store is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy thông tin cửa hàng.",
            )
        if store.store_type not in allowed_types:
            if allowed_types == (StoreType.GROCERY,):
                detail = "Chỉ tài khoản cửa hàng tạp hóa mới có quyền truy cập chức năng này."
            elif allowed_types == (StoreType.SUPPLIER,):
                detail = "Chỉ tài khoản nhà cung ứng mới có quyền truy cập chức năng này."
            else:
                detail = "Loại hình cửa hàng không có quyền truy cập chức năng này."
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=detail,
            )
        return current_user

    return _dependency


require_store_owner = require_store_type(StoreType.GROCERY, StoreType.SUPPLIER, owner_only=True)
require_grocery_user = require_store_type(StoreType.GROCERY)
require_grocery_owner = require_store_type(StoreType.GROCERY, owner_only=True)
require_supplier_user = require_store_type(StoreType.SUPPLIER)
require_supplier_owner = require_store_type(StoreType.SUPPLIER, owner_only=True)


