from decimal import Decimal
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.product_images import save_product_image
from app.models.enums import StoreType
from app.models.inventory import StoreInventory
from app.models.product import Category, Product
from app.models.store import Store, StoreCategory
from app.models.supplier_production import SupplierProductionBatch
from app.schemas.supplier_product import SupplierProductCreateResponse


class SupplierProductService:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create_product_and_first_batch(
        self,
        supplier_store_id: UUID,
        recorded_by: UUID,
        *,
        barcode: str,
        name: str,
        system_category_id: UUID,
        store_category_id: UUID,
        production_cost: Decimal,
        wholesale_price: Decimal,
        first_batch_quantity: int,
        description: str | None,
        image: UploadFile | None,
    ) -> SupplierProductCreateResponse:
        store = await self.db.get(Store, supplier_store_id)
        if store is None or store.store_type != StoreType.SUPPLIER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ tài khoản nhà cung ứng mới được tạo sản phẩm.",
            )

        barcode = barcode.strip()
        name = name.strip()
        description = description.strip() if description else None
        if not barcode or not name:
            raise HTTPException(status_code=422, detail="Mã vạch và tên sản phẩm là bắt buộc.")
        if wholesale_price < 0 or production_cost < 0:
            raise HTTPException(status_code=422, detail="Giá sản xuất và giá sỉ không được âm.")
        if first_batch_quantity <= 0:
            raise HTTPException(status_code=422, detail="Số lượng lô đầu phải lớn hơn 0.")

        category = await self.db.get(Category, system_category_id)
        if category is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy danh mục hệ thống.")
        store_category = await self.db.scalar(select(StoreCategory).where(
            StoreCategory.id == store_category_id,
            StoreCategory.store_id == supplier_store_id,
        ))
        if store_category is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy danh mục riêng của nhà cung ứng.")

        image_path: Path | None = None
        committed = False
        try:
            product = await self.db.scalar(
                select(Product)
                .where(Product.barcode == barcode)
                .with_for_update()
            )
            reused_existing_product = product is not None

            if product is None:
                product = Product(
                    barcode=barcode,
                    original_name=name,
                    description=description,
                    category=category,
                )
                self.db.add(product)
                await self.db.flush()
            else:
                product.category_id = category.id
                product.category = category

            image_url = product.image_url
            if image is not None:
                image_url, image_path = await save_product_image(image)
                product.image_url = image_url

            inventory = await self.db.scalar(
                select(StoreInventory)
                .where(
                    StoreInventory.store_id == supplier_store_id,
                    StoreInventory.product_id == product.id,
                )
                .with_for_update()
            )
            if inventory is None:
                inventory = StoreInventory(
                    store_id=supplier_store_id,
                    product_id=product.id,
                    quantity=first_batch_quantity,
                    selling_price=wholesale_price,
                    cost_price=production_cost,
                    store_category_id=store_category.id,
                    low_stock_threshold=store.default_low_stock_threshold,
                )
                self.db.add(inventory)
            else:
                inventory.quantity += first_batch_quantity
                inventory.selling_price = wholesale_price
                inventory.cost_price = production_cost
                inventory.store_category_id = store_category.id

            self.db.add(SupplierProductionBatch(
                supplier_store_id=supplier_store_id,
                product_id=product.id,
                quantity=first_batch_quantity,
                unit_production_cost=production_cost,
                recorded_by=recorded_by,
            ))

            await self.db.commit()
            committed = True
            await self.db.refresh(product)
            await self.db.refresh(inventory)

            return SupplierProductCreateResponse(
                product_id=product.id,
                barcode=product.barcode,
                name=product.original_name,
                category_name=category.name,
                supplier_category_name=store_category.name,
                production_cost=inventory.cost_price,
                description=product.description,
                image_url=product.image_url,
                wholesale_price=inventory.selling_price,
                stock_quantity=inventory.quantity,
                reused_existing_product=reused_existing_product,
            )
        except Exception:
            await self.db.rollback()
            if image_path is not None and not committed:
                image_path.unlink(missing_ok=True)
            raise

