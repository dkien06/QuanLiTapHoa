import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError

from app.models.enums import PaymentMethod, StoreType, UserRole
from app.models.inventory import StoreInventory
from app.models.product import Category, Product
from app.models.store import Store, StoreCategory
from app.schemas.auth import RegisterOwnerRequest
from app.schemas.order import CheckoutItemRequest, CheckoutRequest
from app.schemas.settings import ChangePasswordRequest, StoreSettingsUpdateRequest
from app.schemas.staff import StaffCreateRequest, StaffUpdateRequest
from app.services.notification import NotificationService
from app.services.order import OrderService
from app.services.supplier_product import SupplierProductService


class SchemaHardeningTests(unittest.TestCase):
    def test_utf8_72_byte_password_rejected_on_all_schemas(self):
        # 40 Vietnamese characters = 40 chars (<= 72) but > 72 UTF-8 bytes
        long_utf8_password = "ệ" * 30
        self.assertLessEqual(len(long_utf8_password), 72)
        self.assertGreater(len(long_utf8_password.encode("utf-8")), 72)

        with self.assertRaises(ValidationError):
            ChangePasswordRequest(current_password="oldpass", new_password=long_utf8_password)
        with self.assertRaises(ValidationError):
            ChangePasswordRequest(current_password=long_utf8_password, new_password="newpassword123")
        with self.assertRaises(ValidationError):
            StaffCreateRequest(username="staff_utf8", password=long_utf8_password, full_name="Nhân viên")
        with self.assertRaises(ValidationError):
            StaffUpdateRequest(password=long_utf8_password)
        with self.assertRaises(ValidationError):
            RegisterOwnerRequest(
                store_name="Tiệm Test",
                store_type=StoreType.GROCERY,
                username="owner_utf8",
                password=long_utf8_password,
                full_name="Chủ Tiệm",
            )

    def test_register_owner_rejects_whitespace_only_and_strips_values(self):
        with self.assertRaises(ValidationError):
            RegisterOwnerRequest(
                store_name="   ",
                username="owner_ok",
                password="password123",
                full_name="Chủ Tiệm",
            )
        with self.assertRaises(ValidationError):
            RegisterOwnerRequest(
                store_name="Tiệm Test",
                username="bad user",
                password="password123",
                full_name="Chủ Tiệm",
            )

        valid = RegisterOwnerRequest(
            store_name="  Tiệm Bình An  ",
            username="  owner_ok  ",
            password="password123",
            full_name="  Nguyễn Văn A  ",
            phone="   ",
        )
        self.assertEqual(valid.store_name, "Tiệm Bình An")
        self.assertEqual(valid.username, "owner_ok")
        self.assertEqual(valid.full_name, "Nguyễn Văn A")
        self.assertIsNone(valid.phone)

    def test_store_settings_rejects_int32_overflow_threshold(self):
        with self.assertRaises(ValidationError):
            StoreSettingsUpdateRequest(default_low_stock_threshold=2_147_483_648)

        valid = StoreSettingsUpdateRequest(default_low_stock_threshold=2_147_483_647)
        self.assertEqual(valid.default_low_stock_threshold, 2_147_483_647)


class SupplierProductReuseTests(unittest.IsolatedAsyncioTestCase):
    async def test_reuses_existing_global_product_for_another_supplier(self):
        supplier_store = SimpleNamespace(
            id=uuid4(),
            store_type=StoreType.SUPPLIER,
            default_low_stock_threshold=25,
        )
        owner_id = uuid4()
        system_cat = Category(id=uuid4(), code="DO_UONG", name="Đồ uống")
        store_cat = StoreCategory(id=uuid4(), store_id=supplier_store.id, name="Nước giải khát")
        existing_product = Product(
            id=uuid4(),
            barcode="8934588012345",
            original_name="Tên Gốc Của Tiệm Khác",
            description=None,
            image_url=None,
            category_id=system_cat.id,
        )
        added_objects = []

        async def fake_get(model, obj_id):
            if model is Store and obj_id == supplier_store.id:
                return supplier_store
            if model is Category and obj_id == system_cat.id:
                return system_cat
            return None

        db = SimpleNamespace(
            get=AsyncMock(side_effect=fake_get),
            scalar=AsyncMock(side_effect=[store_cat, existing_product, None]),
            add=MagicMock(side_effect=lambda obj: added_objects.append(obj)),
            flush=AsyncMock(),
            commit=AsyncMock(),
            rollback=AsyncMock(),
            refresh=AsyncMock(),
        )

        result = await SupplierProductService(db).create_product_and_first_batch(
            supplier_store_id=supplier_store.id,
            recorded_by=owner_id,
            barcode="8934588012345",
            name="Tên Riêng Của Xưởng",
            system_category_id=system_cat.id,
            store_category_id=store_cat.id,
            production_cost=Decimal("4000.00"),
            wholesale_price=Decimal("6500.00"),
            first_batch_quantity=50,
            description="Thùng 24 chai",
            image=None,
        )

        self.assertTrue(result.reused_existing_product)
        self.assertEqual(result.product_id, existing_product.id)
        self.assertEqual(result.name, "Tên Riêng Của Xưởng")
        self.assertEqual(existing_product.original_name, "Tên Gốc Của Tiệm Khác")
        created_invs = [o for o in added_objects if isinstance(o, StoreInventory)]
        self.assertEqual(len(created_invs), 1)
        self.assertEqual(created_invs[0].custom_name, "Tên Riêng Của Xưởng")
        self.assertEqual(created_invs[0].low_stock_threshold, 25)

    async def test_rejects_duplicate_barcode_within_same_supplier(self):
        supplier_store = SimpleNamespace(
            id=uuid4(),
            store_type=StoreType.SUPPLIER,
            default_low_stock_threshold=25,
        )
        system_cat = Category(id=uuid4(), code="DO_UONG", name="Đồ uống")
        store_cat = StoreCategory(id=uuid4(), store_id=supplier_store.id, name="Nước giải khát")
        existing_product = Product(
            id=uuid4(),
            barcode="8934588012345",
            original_name="Nước Suối",
            category_id=system_cat.id,
        )

        async def fake_get(model, obj_id):
            if model is Store and obj_id == supplier_store.id:
                return supplier_store
            if model is Category and obj_id == system_cat.id:
                return system_cat
            return None

        db = SimpleNamespace(
            get=AsyncMock(side_effect=fake_get),
            scalar=AsyncMock(side_effect=[store_cat, existing_product, uuid4()]),
            add=MagicMock(),
            flush=AsyncMock(),
            commit=AsyncMock(),
            rollback=AsyncMock(),
            refresh=AsyncMock(),
        )

        with self.assertRaises(HTTPException) as ctx:
            await SupplierProductService(db).create_product_and_first_batch(
                supplier_store_id=supplier_store.id,
                recorded_by=uuid4(),
                barcode="8934588012345",
                name="Nước Suối",
                system_category_id=system_cat.id,
                store_category_id=store_cat.id,
                production_cost=Decimal("4000.00"),
                wholesale_price=Decimal("6500.00"),
                first_batch_quantity=50,
                description=None,
                image=None,
            )

        self.assertEqual(ctx.exception.status_code, 409)
        db.commit.assert_not_awaited()


class NotificationSyncAndOrderAuditTests(unittest.IsolatedAsyncioTestCase):
    async def test_sync_low_stock_state_resolves_when_restocked_above_threshold(self):
        noti_repo = SimpleNamespace(
            db=SimpleNamespace(new=set()),
            resolve_low_stock_by_inventory=AsyncMock(return_value=1),
            get_unread_low_stock_by_inventory=AsyncMock(return_value=[]),
            add_notifications=MagicMock(),
        )
        user_repo = SimpleNamespace(get_by_store_id=AsyncMock(return_value=[]))
        service = NotificationService(noti_repo, user_repo)

        inv = SimpleNamespace(id=uuid4(), quantity=50, low_stock_threshold=10)
        await service.sync_low_stock_state(store_id=uuid4(), inventory=inv, product_name="Coca-Cola")

        noti_repo.resolve_low_stock_by_inventory.assert_awaited_once_with(inv.id)
        noti_repo.add_notifications.assert_not_called()

    async def test_order_history_rejects_inverted_date_range_and_normalizes_naive(self):
        order_repo = SimpleNamespace(
            get_orders_by_store=AsyncMock(return_value=([], 0)),
        )
        service = OrderService(order_repo, SimpleNamespace())
        user = SimpleNamespace(id=uuid4(), store_id=uuid4(), role=UserRole.OWNER)

        with self.assertRaises(HTTPException) as ctx:
            await service.get_order_history(
                user,
                start_date=datetime(2026, 12, 10),
                end_date=datetime(2026, 12, 1),
            )
        self.assertEqual(ctx.exception.status_code, 422)

        await service.get_order_history(
            user,
            start_date=datetime(2026, 12, 1, 0, 0),
            end_date=datetime(2026, 12, 10, 23, 59),
        )
        kwargs = order_repo.get_orders_by_store.await_args.kwargs
        self.assertEqual(kwargs["start_date"].utcoffset(), timedelta(hours=7))
        self.assertEqual(kwargs["end_date"].utcoffset(), timedelta(hours=7))

    async def test_checkout_rejects_money_overflow(self):
        product_id = uuid4()
        inventory = SimpleNamespace(
            id=uuid4(),
            product_id=product_id,
            custom_name="Hàng Siêu Đắt",
            product=SimpleNamespace(original_name="Hàng Siêu Đắt"),
            quantity=100,
            selling_price=Decimal("999999999999.00"),
            low_stock_threshold=5,
        )
        order_repo = SimpleNamespace(
            db=SimpleNamespace(flush=AsyncMock(), commit=AsyncMock(), refresh=AsyncMock()),
            add_order=MagicMock(),
            add_order_items=MagicMock(),
            get_inventory_for_update=AsyncMock(return_value=inventory),
        )
        service = OrderService(order_repo, SimpleNamespace(notify_low_stock=AsyncMock()))
        user = SimpleNamespace(id=uuid4(), store_id=uuid4(), role=UserRole.OWNER)

        with self.assertRaises(HTTPException) as ctx:
            await service.checkout(
                user,
                CheckoutRequest(
                    items=[CheckoutItemRequest(product_id=product_id, quantity=2)],
                    payment_method=PaymentMethod.CASH,
                    discount_amount=Decimal("0.00"),
                ),
            )
        self.assertEqual(ctx.exception.status_code, 422)
        order_repo.db.commit.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
