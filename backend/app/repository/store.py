from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.store import Store


class StoreRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, store_id: UUID) -> Optional[Store]:
        query = select(Store).where(Store.id == store_id)
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def create_store(self, store: Store) -> Store:
        self.db.add(store)
        await self.db.flush()
        await self.db.refresh(store)
        return store

    async def update_store(self, store: Store, **fields: Any) -> Store:
        for field_name, value in fields.items():
            setattr(store, field_name, value)
        await self.db.flush()
        await self.db.refresh(store)
        return store
