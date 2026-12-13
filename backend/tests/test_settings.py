import json
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql

from app.core.dependencies import get_current_user, require_owner
from app.core.security import get_password_hash, verify_password
from app.main import app
from app.models.enums import PurchaseOrderStatus, StoreType, UserRole
from app.models.inventory import StoreInventory
from app.models.manual_purchase import ManualPurchaseReceipt
from app.models.product import Category, Product
from app.models.store import Store, StoreCategory
from app.repository.store import StoreRepository
from app.routers.inventory import create_manual_import
from app.routers.purchase_orders import update_purchase_order_status
from app.routers.settings import get_settings_service
from app.schemas.auth import StoreResponse, UserLogin, UserResponse
from app.schemas.inventory import ManualImportRequest
from app.schemas.purchase_order import PurchaseOrderStatusRequest
from app.schemas.settings import (
    ChangePasswordRequest,
    ProfileUpdateRequest,
    StoreSettingsUpdateRequest,
)
from app.services.auth import AuthService
from app.services.settings import SettingsService
from app.services.supplier_product import SupplierProductService


def _make_store(
    *,
    store_id=None,
    name: str = "Tạp hóa Bình An",
    store_type: StoreType = StoreType.GROCERY,
    phone: str | None = "0901234567",
    address: str | None = "123 Nguyễn Trãi, Q.5",
    default_low_stock_threshold: int = 30,
):
    return SimpleNamespace(
        id=store_id or uuid4(),
        name=name,
        store_type=store_type,
        phone=phone,
        address=address,
        default_low_stock_threshold=default_low_stock_threshold,
    )


def _make_user(
    *,
    role: UserRole = UserRole.OWNER,
    store=None,
    username: str = "chu_tiem",
    full_name: str = "Nguyễn Văn An",
    phone: str | None = "0901234567",
    password: str = "oldpass123",
    is_active: bool = True,
):
    store = store or _make_store()
    return SimpleNamespace(
        id=uuid4(),
        store_id=store.id,
        username=username,
        password_hash=get_password_hash(password),
        full_name=full_name,
        phone=phone,
        role=role,
        is_active=is_active,
        created_at=datetime.now(timezone.utc),
        store=store,
    )


async def _asgi_request(
    method: str,
    path: str,
    body: dict | None = None,
) -> tuple[int, dict]:
    raw_body = json.dumps(body).encode("utf-8") if body is not None else b""
    headers = [(b"content-type", b"application/json")] if body is not None else []
    sent = False
    status_code = 500
    response_chunks: list[bytes] = []

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": raw_body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            response_chunks.append(message.get("body", b""))

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": headers,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    await app(scope, receive, send)
    payload = b"".join(response_chunks).decode("utf-8")
    return status_code, json.loads(payload) if payload else {}


class SettingsSchemaTests(unittest.TestCase):
    def test_profile_update_strips_and_validates_fields(self):
        data = ProfileUpdateRequest(full_name="  Trần Thị B  ", phone="   ")
        self.assertEqual(data.full_name, "Trần Thị B")
        self.assertIsNone(data.phone)

        with self.assertRaises(ValidationError):
            ProfileUpdateRequest(full_name=" A ", phone="0909")

    def test_change_password_rejects_same_or_short_password(self):
        with self.assertRaises(ValidationError):
            ChangePasswordRequest(current_password="secret123", new_password="secret123")

        with self.assertRaises(ValidationError):
            ChangePasswordRequest(current_password="secret123", new_password="123")

    def test_store_settings_update_validates_threshold_and_partial_fields(self):
        data = StoreSettingsUpdateRequest(default_low_stock_threshold=0)
        self.assertEqual(data.default_low_stock_threshold, 0)
        self.assertNotIn("name", data.model_fields_set)

        with self.assertRaises(ValidationError):
            StoreSettingsUpdateRequest(default_low_stock_threshold=-1)

    def test_user_response_includes_store_default_low_stock_threshold(self):
        store = _make_store(default_low_stock_threshold=18)
        user = _make_user(store=store)
        response = UserResponse.model_validate(user)
        self.assertIsInstance(response.store, StoreResponse)
        self.assertEqual(response.store.default_low_stock_threshold, 18)


class StoreRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_get_by_id_queries_store_by_id(self):
        store = _make_store()
        db = SimpleNamespace(
            execute=AsyncMock(
                return_value=SimpleNamespace(scalar_one_or_none=lambda: store)
            )
        )

        result = await StoreRepository(db).get_by_id(store.id)

        self.assertIs(result, store)
        stmt = db.execute.await_args.args[0]
        compiled = stmt.compile(dialect=postgresql.dialect())
        self.assertIn("stores.id =", str(compiled))
        self.assertIn(store.id, compiled.params.values())

    async def test_update_store_applies_fields_flushes_and_refreshes(self):
        store = _make_store(name="Cũ", default_low_stock_threshold=30)
        db = SimpleNamespace(flush=AsyncMock(), refresh=AsyncMock())

        updated = await StoreRepository(db).update_store(
            store,
            name="Mới",
            default_low_stock_threshold=12,
        )

        self.assertEqual(updated.name, "Mới")
        self.assertEqual(updated.default_low_stock_threshold, 12)
        db.flush.assert_awaited_once()
        db.refresh.assert_awaited_once_with(store)


class SettingsServiceAndRouterTests(unittest.IsolatedAsyncioTestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    async def test_staff_can_update_profile_and_change_password_and_login_with_new_password(self):
        store = _make_store()
        staff = _make_user(
            role=UserRole.STAFF,
            store=store,
            username="nhanvien_01",
            full_name="Nhân Viên Cũ",
            phone="0911111111",
            password="old_password",
        )
        db = SimpleNamespace(commit=AsyncMock(), flush=AsyncMock(), refresh=AsyncMock())
        user_repo = SimpleNamespace(
            db=db,
            get_user_by_name=AsyncMock(return_value=staff),
        )
        store_repo = SimpleNamespace(
            db=db,
            get_by_id=AsyncMock(return_value=store),
            update_store=AsyncMock(),
        )
        service = SettingsService(user_repo=user_repo, store_repo=store_repo)

        app.dependency_overrides[get_current_user] = lambda: staff
        app.dependency_overrides[get_settings_service] = lambda: service

        # 1. STAFF cập nhật profile thành công
        status_code, data = await _asgi_request(
            "PATCH",
            "/api/v1/settings/profile",
            {"full_name": "Trần Văn Nhân Viên", "phone": "0988888888"},
        )
        self.assertEqual(status_code, 200)
        self.assertEqual(data["full_name"], "Trần Văn Nhân Viên")
        self.assertEqual(data["phone"], "0988888888")
        self.assertEqual(data["store"]["default_low_stock_threshold"], 30)

        # 2. STAFF đổi mật khẩu thành công
        status_code, pwd_data = await _asgi_request(
            "POST",
            "/api/v1/settings/change-password",
            {"current_password": "old_password", "new_password": "new_password_999"},
        )
        self.assertEqual(status_code, 200)
        self.assertIn("thành công", pwd_data["message"].lower())
        self.assertTrue(verify_password("new_password_999", staff.password_hash))

        # 3. Mật khẩu mới hoạt động ở lần login tiếp theo, mật khẩu cũ bị từ chối
        auth_service = AuthService(user_repo=user_repo, store_repo=store_repo)
        token = await auth_service.login(
            UserLogin(username="nhanvien_01", password="new_password_999")
        )
        self.assertTrue(token.access_token)

        with self.assertRaises(HTTPException) as ctx:
            await auth_service.login(
                UserLogin(username="nhanvien_01", password="old_password")
            )
        self.assertEqual(ctx.exception.status_code, 401)

    async def test_staff_is_forbidden_from_updating_store_settings_but_can_read(self):
        store = _make_store(default_low_stock_threshold=20)
        staff = _make_user(role=UserRole.STAFF, store=store, username="staff_test")
        db = SimpleNamespace(commit=AsyncMock(), flush=AsyncMock(), refresh=AsyncMock())
        service = SettingsService(
            user_repo=SimpleNamespace(db=db),
            store_repo=SimpleNamespace(
                db=db,
                get_by_id=AsyncMock(return_value=store),
                update_store=AsyncMock(),
            ),
        )

        app.dependency_overrides[get_current_user] = lambda: staff
        app.dependency_overrides[get_settings_service] = lambda: service

        # GET /api/v1/settings/store -> 200
        get_status, get_data = await _asgi_request("GET", "/api/v1/settings/store")
        self.assertEqual(get_status, 200)
        self.assertEqual(get_data["default_low_stock_threshold"], 20)

        # PATCH /api/v1/settings/store -> 403 (bị chặn bởi require_owner)
        patch_status, _ = await _asgi_request(
            "PATCH",
            "/api/v1/settings/store",
            {"name": "Cửa hàng bị đổi trái phép", "default_low_stock_threshold": 5},
        )
        self.assertEqual(patch_status, 403)
        self.assertEqual(store.name, "Tạp hóa Bình An")
        self.assertEqual(store.default_low_stock_threshold, 20)

        # Kiểm tra trực tiếp dependency require_owner
        with self.assertRaises(HTTPException) as ctx:
            await require_owner(staff)
        self.assertEqual(ctx.exception.status_code, 403)

    async def test_change_password_with_wrong_current_password_returns_400(self):
        owner = _make_user(role=UserRole.OWNER, password="real_password")
        original_hash = owner.password_hash
        db = SimpleNamespace(commit=AsyncMock())
        service = SettingsService(
            user_repo=SimpleNamespace(db=db),
            store_repo=SimpleNamespace(db=db),
        )

        app.dependency_overrides[get_current_user] = lambda: owner
        app.dependency_overrides[get_settings_service] = lambda: service

        status_code, body = await _asgi_request(
            "POST",
            "/api/v1/settings/change-password",
            {"current_password": "wrong_password", "new_password": "another_password"},
        )
        self.assertEqual(status_code, 400)
        self.assertIn("không chính xác", body["detail"].lower())
        self.assertEqual(owner.password_hash, original_hash)
        db.commit.assert_not_awaited()

    async def test_owner_updates_store_info_and_default_low_stock_threshold(self):
        store = _make_store(
            name="Tiệm Cũ",
            phone="0900000000",
            address="Địa chỉ cũ",
            default_low_stock_threshold=30,
        )
        owner = _make_user(role=UserRole.OWNER, store=store)
        db = SimpleNamespace(commit=AsyncMock(), flush=AsyncMock(), refresh=AsyncMock())
        store_repo = StoreRepository(db)
        store_repo.get_by_id = AsyncMock(return_value=store)
        service = SettingsService(
            user_repo=SimpleNamespace(db=db),
            store_repo=store_repo,
        )

        app.dependency_overrides[get_current_user] = lambda: owner
        app.dependency_overrides[get_settings_service] = lambda: service

        # Partial update: chỉ đổi tên và ngưỡng tồn kho mặc định
        status_code, body = await _asgi_request(
            "PATCH",
            "/api/v1/settings/store",
            {
                "name": "Tạp hóa Bình An Mới",
                "address": "456 Lê Lợi, Q.1",
                "default_low_stock_threshold": 15,
            },
        )
        self.assertEqual(status_code, 200)
        self.assertEqual(body["name"], "Tạp hóa Bình An Mới")
        self.assertEqual(body["phone"], "0900000000")
        self.assertEqual(body["address"], "456 Lê Lợi, Q.1")
        self.assertEqual(body["default_low_stock_threshold"], 15)
        db.commit.assert_awaited_once()

        # Giá trị âm bị chặn 422
        bad_status, _ = await _asgi_request(
            "PATCH",
            "/api/v1/settings/store",
            {"default_low_stock_threshold": -5},
        )
        self.assertEqual(bad_status, 422)


class DefaultThresholdIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_purchase_order_receive_uses_store_default_low_stock_threshold(self):
        grocery_store = _make_store(
            store_type=StoreType.GROCERY,
            name="Tiệm Bình An",
            default_low_stock_threshold=14,
        )
        supplier_store = _make_store(
            store_type=StoreType.SUPPLIER,
            name="Xưởng Acecook",
            default_low_stock_threshold=50,
        )
        owner = _make_user(role=UserRole.OWNER, store=grocery_store)
        product_id = uuid4()
        order_id = uuid4()
        order = SimpleNamespace(
            id=order_id,
            grocery_store_id=grocery_store.id,
            supplier_store_id=supplier_store.id,
            created_by=owner.id,
            status=PurchaseOrderStatus.SHIPPING,
            total_amount=Decimal("200000.00"),
            note=None,
            cancellation_reason=None,
            created_at=datetime.now(timezone.utc),
            received_at=None,
            grocery_store=grocery_store,
            supplier_store=supplier_store,
            items=[
                SimpleNamespace(
                    product_id=product_id,
                    quantity=20,
                    unit_price=Decimal("10000.00"),
                    product=SimpleNamespace(barcode="893456000001", original_name="Mì Hảo Hảo"),
                )
            ],
        )

        added_objects = []

        async def fake_get(model, obj_id):
            if model is Store:
                if obj_id == grocery_store.id:
                    return grocery_store
                if obj_id == supplier_store.id:
                    return supplier_store
            return None

        items_exec = SimpleNamespace(
            scalars=lambda: SimpleNamespace(all=lambda: order.items)
        )
        updated_exec = SimpleNamespace(
            unique=lambda: SimpleNamespace(scalar_one=lambda: order)
        )
        db = SimpleNamespace(
            get=AsyncMock(side_effect=fake_get),
            scalar=AsyncMock(side_effect=[order, None]),
            execute=AsyncMock(side_effect=[items_exec, updated_exec]),
            add=MagicMock(side_effect=lambda obj: added_objects.append(obj)),
            commit=AsyncMock(),
        )

        mock_noti = SimpleNamespace(
            notify_purchase_order_event=AsyncMock(),
            notify_low_stock=AsyncMock(),
        )

        with patch("app.routers.purchase_orders._notification_service", return_value=mock_noti):
            response = await update_purchase_order_status(
                order_id=order_id,
                payload=PurchaseOrderStatusRequest(status=PurchaseOrderStatus.RECEIVED),
                current_user=owner,
                db=db,
            )

        self.assertEqual(response.status, PurchaseOrderStatus.RECEIVED)
        created_inventories = [obj for obj in added_objects if isinstance(obj, StoreInventory)]
        self.assertEqual(len(created_inventories), 1)
        self.assertEqual(created_inventories[0].low_stock_threshold, 14)
        self.assertEqual(created_inventories[0].quantity, 20)

    async def test_manual_import_uses_store_default_low_stock_threshold(self):
        grocery_store = _make_store(
            store_type=StoreType.GROCERY,
            default_low_stock_threshold=12,
        )
        owner = _make_user(role=UserRole.OWNER, store=grocery_store)
        added_objects = []

        async def fake_flush():
            for obj in added_objects:
                if isinstance(obj, Product) and obj.id is None:
                    obj.id = uuid4()

        async def fake_refresh(obj):
            if isinstance(obj, ManualPurchaseReceipt) and obj.id is None:
                obj.id = uuid4()

        db = SimpleNamespace(
            get=AsyncMock(return_value=grocery_store),
            scalar=AsyncMock(side_effect=[None, None]),
            add=MagicMock(side_effect=lambda obj: added_objects.append(obj)),
            flush=AsyncMock(side_effect=fake_flush),
            commit=AsyncMock(),
            refresh=AsyncMock(side_effect=fake_refresh),
        )

        result = await create_manual_import(
            payload=ManualImportRequest(
                supplier_name="Chợ sỉ Bình Điền",
                product_name="Nước suối Aquafina 500ml",
                barcode="8934588012345",
                quantity=40,
                cost_price=Decimal("4000.00"),
                selling_price=Decimal("6000.00"),
            ),
            current_user=owner,
            db=db,
        )

        self.assertEqual(result.quantity, 40)
        created_inventories = [obj for obj in added_objects if isinstance(obj, StoreInventory)]
        self.assertEqual(len(created_inventories), 1)
        self.assertEqual(created_inventories[0].low_stock_threshold, 12)

    async def test_supplier_create_product_uses_store_default_low_stock_threshold(self):
        supplier_store = _make_store(
            store_type=StoreType.SUPPLIER,
            name="Xưởng Đồ Uống",
            default_low_stock_threshold=45,
        )
        owner = _make_user(role=UserRole.OWNER, store=supplier_store)
        system_cat = Category(id=uuid4(), code="DO_UONG", name="Đồ uống")
        store_cat = StoreCategory(id=uuid4(), store_id=supplier_store.id, name="Nước giải khát")
        added_objects = []

        async def fake_get(model, obj_id):
            if model is Store and obj_id == supplier_store.id:
                return supplier_store
            if model is Category and obj_id == system_cat.id:
                return system_cat
            return None

        async def fake_flush():
            for obj in added_objects:
                if isinstance(obj, Product) and obj.id is None:
                    obj.id = uuid4()

        db = SimpleNamespace(
            get=AsyncMock(side_effect=fake_get),
            scalar=AsyncMock(side_effect=[store_cat, None, None]),
            add=MagicMock(side_effect=lambda obj: added_objects.append(obj)),
            flush=AsyncMock(side_effect=fake_flush),
            commit=AsyncMock(),
            rollback=AsyncMock(),
            refresh=AsyncMock(),
        )

        service = SupplierProductService(db)
        result = await service.create_product_and_first_batch(
            supplier_store_id=supplier_store.id,
            recorded_by=owner.id,
            barcode="8934588099999",
            name="Trà xanh 0 độ",
            system_category_id=system_cat.id,
            store_category_id=store_cat.id,
            production_cost=Decimal("5000.00"),
            wholesale_price=Decimal("7500.00"),
            first_batch_quantity=100,
            description="Lốc 6 chai",
            image=None,
        )

        self.assertEqual(result.stock_quantity, 100)
        created_inventories = [obj for obj in added_objects if isinstance(obj, StoreInventory)]
        self.assertEqual(len(created_inventories), 1)
        self.assertEqual(created_inventories[0].low_stock_threshold, 45)


if __name__ == "__main__":
    unittest.main()
