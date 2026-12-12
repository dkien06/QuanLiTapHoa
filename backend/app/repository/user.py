from typing import Any, List, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.enums import UserRole
from app.models.user import User


class UserRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, user_id: UUID) -> Optional[User]:
        query = select(User).options(joinedload(User.store)).where(User.id == user_id)
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def get_user_by_name(self, username: str) -> Optional[User]:
        query = select(User).where(User.username == username)
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def get_by_store_id(self, store_id: UUID) -> List[User]:
        query = select(User).where(User.store_id == store_id)
        result = await self.db.execute(query)
        return list(result.scalars().all())

    async def list_staff_by_store(self, store_id: UUID) -> List[User]:
        query = (
            select(User)
            .where(User.store_id == store_id, User.role == UserRole.STAFF)
            .order_by(User.created_at.desc())
        )
        result = await self.db.execute(query)
        return list(result.scalars().all())

    async def get_staff_by_id(self, store_id: UUID, user_id: UUID) -> Optional[User]:
        query = select(User).where(
            User.store_id == store_id,
            User.id == user_id,
            User.role == UserRole.STAFF,
        )
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def create_user(self, user: User) -> User:
        self.db.add(user)
        await self.db.flush()
        await self.db.refresh(user)
        return user

    async def update_user(self, user: User, **fields: Any) -> User:
        for field_name, value in fields.items():
            setattr(user, field_name, value)
        await self.db.flush()
        return user
