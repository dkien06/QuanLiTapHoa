import unicodedata
import uuid
from typing import List, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload
from app.models.product import Product

from app.models.inventory import StoreInventory


def normalize_search_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.lower())
    without_marks = "".join(char for char in decomposed if unicodedata.category(char) != "Mn")
    return without_marks.replace("đ", "d").strip()


class InventoryRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_store_inventory(self, store_id: uuid.UUID) -> List[StoreInventory]:
        query = (
            select(StoreInventory)
            .options(
                joinedload(StoreInventory.product).joinedload(Product.category),
                joinedload(StoreInventory.store_category),
            )
            .where(StoreInventory.store_id == store_id)
        )
        result = await self.db.execute(query)
        return result.unique().scalars().all()

    async def get_store_inventory_item(
        self, store_id: uuid.UUID, product_id: uuid.UUID
    ) -> StoreInventory | None:
        query = (
            select(StoreInventory)
            .options(
                joinedload(StoreInventory.product).joinedload(Product.category),
                joinedload(StoreInventory.store_category),
            )
            .where(
                StoreInventory.store_id == store_id,
                StoreInventory.product_id == product_id,
            )
            .with_for_update(of=StoreInventory)
        )
        result = await self.db.execute(query)
        return result.unique().scalar_one_or_none()

    async def search_suggestions(
        self, store_id: uuid.UUID, search: str, limit: int
    ) -> List[StoreInventory]:
        query = (
            select(StoreInventory)
            .options(
                joinedload(StoreInventory.product),
                joinedload(StoreInventory.store_category),
            )
            .where(StoreInventory.store_id == store_id)
        )
        result = await self.db.execute(query)
        inventory_items = result.unique().scalars().all()

        normalized_search = normalize_search_text(search)
        ranked_items: List[Tuple[Tuple[int, str], StoreInventory]] = []

        for item in inventory_items:
            product = item.product
            name = item.custom_name or product.original_name
            normalized_name = normalize_search_text(name)
            normalized_barcode = normalize_search_text(product.barcode)
            category_name = item.store_category.name if item.store_category else ""
            normalized_category = normalize_search_text(category_name)

            if normalized_barcode == normalized_search:
                rank = 0
            elif normalized_barcode.startswith(normalized_search):
                rank = 1
            elif normalized_name == normalized_search:
                rank = 2
            elif normalized_name.startswith(normalized_search):
                rank = 3
            elif normalized_search in normalized_name:
                rank = 4
            elif normalized_search in normalized_category:
                rank = 5
            else:
                continue

            ranked_items.append(((rank, normalized_name), item))

        ranked_items.sort(key=lambda entry: entry[0])
        return [item for _, item in ranked_items[:limit]]
