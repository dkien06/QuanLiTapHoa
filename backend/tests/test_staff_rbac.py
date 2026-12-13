import json
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.dialects import postgresql

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.core.security import create_access_token, get_password_hash, verify_password
from app.main import app
from app.models.enums import PaymentMethod, PurchaseOrderStatus, StoreType, UserRole
from app.models.inventory import StoreInventory
from app.models.supplier_production import SupplierProductionBatch
from app.models.user import User
from app.repository.user import UserRepository
from app.routers.pos import get_order_service
from app.routers.staff import get_staff_service
from app.schemas.auth import UserLogin
from app.schemas.order import OrderItemResponse, OrderResponse
from app.services.auth import AuthService
from app.services.staff import StaffService


def _make_store(
    *,
    store_id=None,
    name: str = "Tạp hóa Bình An",
    store_type: StoreType = StoreType.GROCERY,
    default_low_stock_threshold: int = 30,
):
    return SimpleNamespace(
        id=store_id or uuid4(),
        name=name,
        store_type=store_type,
        phone="0901234567",
        address="123 Nguyễn Trãi, Q.5",
        default_low_stock_threshold=default_low_stock_threshold,
    )


def _make_user(
    *,
    user_id=None,
    role: UserRole = UserRole.OWNER,
    store=None,
    username: str = "owner_01",
    full_name: str = "Nguyễn Văn Chủ",
    phone: str | None = "0901234567",
    password: str = "secret123",
    is_active: bool = True,
):
    store = store or _make_store()
    return SimpleNamespace(
        id=user_id or uuid4(),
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
    *,
    body: dict | None = None,
    query_string: str = "",
) -> tuple[int, dict | list]:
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
        "query_string": query_string.encode("ascii"),
        "headers": headers,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    await app(scope, receive, send)
    payload = b"".join(response_chunks).decode("utf-8")
    return status_code, json.loads(payload) if payload else {}


class StaffRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_list_staff_by_store_filters_store_and_staff_role_desc(self):
        store_id = uuid4()
        staff = _make_user(role=UserRole.STAFF, store=_make_store(store_id=store_id))
        db = SimpleNamespace(
            execute=AsyncMock(
                return_value=SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: [staff]))
            )
        )

        rows = await UserRepository(db).list_staff_by_store(store_id)

        self.assertEqual(rows, [staff])
        stmt = db.execute.await_args.args[0]
        compiled = stmt.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("users.store_id =", sql)
        self.assertIn("users.role =", sql)
        self.assertIn("ORDER BY users.created_at DESC", sql)
        self.assertIn(store_id, compiled.params.values())

    async def test_get_staff_by_id_scopes_to_store_and_staff_role(self):
        store_id = uuid4()
        staff_id = uuid4()
        db = SimpleNamespace(
            execute=AsyncMock(
                return_value=SimpleNamespace(scalar_one_or_none=lambda: None)
            )
        )

        result = await UserRepository(db).get_staff_by_id(store_id, staff_id)

        self.assertIsNone(result)
        stmt = db.execute.await_args.args[0]
        compiled = stmt.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("users.store_id =", sql)
        self.assertIn("users.id =", sql)
        self.assertIn("users.role =", sql)
        self.assertIn(store_id, compiled.params.values())
        self.assertIn(staff_id, compiled.params.values())


class StaffCrudAndIsolationTests(unittest.IsolatedAsyncioTestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    async def test_owner_creates_lists_and_updates_staff_while_staff_is_forbidden(self):
        store = _make_store(store_type=StoreType.GROCERY)
        owner = _make_user(role=UserRole.OWNER, store=store, username="owner_a")
        existing_staff = _make_user(
            role=UserRole.STAFF,
            store=store,
            username="staff_existing",
            full_name="Nhân viên A",
        )
        users_by_name = {owner.username: owner, existing_staff.username: existing_staff}
        staff_by_id = {existing_staff.id: existing_staff}

        async def fake_create_user(user: User):
            user.id = uuid4()
            user.created_at = datetime.now(timezone.utc)
            users_by_name[user.username] = user
            staff_by_id[user.id] = user
            return user

        async def fake_update_user(user, **fields):
            for key, value in fields.items():
                setattr(user, key, value)
            return user

        db = SimpleNamespace(commit=AsyncMock(), flush=AsyncMock())
        user_repo = SimpleNamespace(
            db=db,
            get_user_by_name=AsyncMock(side_effect=lambda name: users_by_name.get(name)),
            list_staff_by_store=AsyncMock(side_effect=lambda sid: [u for u in staff_by_id.values() if u.store_id == sid]),
            get_staff_by_id=AsyncMock(
                side_effect=lambda sid, uid: staff_by_id.get(uid)
                if staff_by_id.get(uid) and staff_by_id[uid].store_id == sid
                else None
            ),
            create_user=AsyncMock(side_effect=fake_create_user),
            update_user=AsyncMock(side_effect=fake_update_user),
        )
        service = StaffService(user_repo=user_repo)

        app.dependency_overrides[get_current_user] = lambda: owner
        app.dependency_overrides[get_staff_service] = lambda: service

        # 1. OWNER tạo STAFF thành công
        status_code, created = await _asgi_request(
            "POST",
            "/api/v1/staff",
            body={
                "username": "nhanvien_moi",
                "password": "password123",
                "full_name": "Trần Văn Mới",
                "phone": "0912345678",
            },
        )
        self.assertEqual(status_code, 201)
        self.assertEqual(created["username"], "nhanvien_moi")
        self.assertEqual(created["role"], "STAFF")
        self.assertEqual(created["store_id"], str(store.id))
        self.assertTrue(created["is_active"])
        self.assertNotIn("password_hash", created)

        # 2. Trùng username -> 409
        dup_status, _ = await _asgi_request(
            "POST",
            "/api/v1/staff",
            body={
                "username": "nhanvien_moi",
                "password": "password123",
                "full_name": "Trùng Tên",
            },
        )
        self.assertEqual(dup_status, 409)

        # 3. OWNER xem danh sách nhân viên
        list_status, list_body = await _asgi_request("GET", "/api/v1/staff")
        self.assertEqual(list_status, 200)
        self.assertEqual(list_body["total"], 2)

        # 4. OWNER sửa thông tin, đặt lại mật khẩu và khóa tài khoản nhân viên
        patch_status, updated = await _asgi_request(
            "PATCH",
            f"/api/v1/staff/{existing_staff.id}",
            body={
                "full_name": "Nhân viên Đã Sửa",
                "phone": "0988777666",
                "is_active": False,
                "password": "reset_password_99",
            },
        )
        self.assertEqual(patch_status, 200)
        self.assertEqual(updated["full_name"], "Nhân viên Đã Sửa")
        self.assertEqual(updated["phone"], "0988777666")
        self.assertFalse(updated["is_active"])
        self.assertTrue(verify_password("reset_password_99", existing_staff.password_hash))

        # 5. STAFF cố gọi GET/POST/PATCH /api/v1/staff bị chặn 403
        app.dependency_overrides[get_current_user] = lambda: existing_staff
        for method, path, payload in [
            ("GET", "/api/v1/staff", None),
            (
                "POST",
                "/api/v1/staff",
                {
                    "username": "hack_staff",
                    "password": "password123",
                    "full_name": "Hack Staff",
                },
            ),
            ("PATCH", f"/api/v1/staff/{existing_staff.id}", {"is_active": True}),
        ]:
            code, _ = await _asgi_request(method, path, body=payload)
            self.assertEqual(code, 403)

    async def test_owner_store_a_cannot_modify_staff_of_store_b_returns_404(self):
        store_a = _make_store(name="Tiệm A")
        store_b = _make_store(name="Tiệm B")
        owner_a = _make_user(role=UserRole.OWNER, store=store_a, username="owner_a")
        staff_b = _make_user(role=UserRole.STAFF, store=store_b, username="staff_b")

        db = SimpleNamespace(commit=AsyncMock())
        user_repo = SimpleNamespace(
            db=db,
            get_staff_by_id=AsyncMock(return_value=None),
        )
        service = StaffService(user_repo=user_repo)

        app.dependency_overrides[get_current_user] = lambda: owner_a
        app.dependency_overrides[get_staff_service] = lambda: service

        status_code, _ = await _asgi_request(
            "PATCH",
            f"/api/v1/staff/{staff_b.id}",
            body={"is_active": False},
        )
        self.assertEqual(status_code, 404)
        user_repo.get_staff_by_id.assert_awaited_once_with(store_a.id, staff_b.id)


class LockedStaffAuthTests(unittest.IsolatedAsyncioTestCase):
    async def test_locked_staff_cannot_login_or_use_existing_token(self):
        store = _make_store()
        locked_staff = _make_user(
            role=UserRole.STAFF,
            store=store,
            username="locked_staff",
            password="password123",
            is_active=False,
        )
        db = SimpleNamespace(commit=AsyncMock())
        user_repo = SimpleNamespace(
            db=db,
            get_user_by_name=AsyncMock(return_value=locked_staff),
            get_by_id=AsyncMock(return_value=locked_staff),
        )
        auth_service = AuthService(user_repo=user_repo, store_repo=SimpleNamespace(db=db))

        # 1. Không thể login khi is_active = False
        with self.assertRaises(HTTPException) as login_ctx:
            await auth_service.login(
                UserLogin(username="locked_staff", password="password123")
            )
        self.assertIn(login_ctx.exception.status_code, {400, 403})

        # 2. Không thể dùng token cũ khi is_active = False
        token = create_access_token(
            {
                "sub": str(locked_staff.id),
                "store_id": str(store.id),
                "role": UserRole.STAFF.value,
            }
        )
        with patch("app.core.dependencies.UserRepository", return_value=user_repo):
            with self.assertRaises(HTTPException) as token_ctx:
                await get_current_user(
                    credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=token),
                    db=db,
                )
        self.assertIn(token_ctx.exception.status_code, {400, 401, 403})


class GroceryRbacTests(unittest.IsolatedAsyncioTestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    async def test_grocery_staff_allowed_pos_suggestions_and_receive_order_but_blocked_admin_apis(self):
        grocery_store = _make_store(store_type=StoreType.GROCERY, name="Tiệm Bình An")
        supplier_store = _make_store(store_type=StoreType.SUPPLIER, name="Xưởng Acecook")
        grocery_staff = _make_user(
            role=UserRole.STAFF,
            store=grocery_store,
            username="grocery_staff",
        )
        product_id = uuid4()
        order_id = uuid4()

        fake_order_response = OrderResponse(
            id=uuid4(),
            store_id=grocery_store.id,
            cashier_id=grocery_staff.id,
            total_amount=Decimal("20000.00"),
            discount_amount=Decimal("0.00"),
            payment_method=PaymentMethod.CASH,
            created_at=datetime.now(timezone.utc),
            items=[
                OrderItemResponse(
                    product_id=product_id,
                    quantity=2,
                    unit_price=Decimal("10000.00"),
                )
            ],
        )
        fake_order_service = SimpleNamespace(
            checkout=AsyncMock(return_value=fake_order_response),
            get_order_history=AsyncMock(),
            get_order_detail=AsyncMock(),
        )

        app.dependency_overrides[get_current_user] = lambda: grocery_staff
        app.dependency_overrides[get_order_service] = lambda: fake_order_service
        app.dependency_overrides[get_db] = lambda: SimpleNamespace()

        # 1. POS checkout -> 201 OK
        checkout_code, checkout_data = await _asgi_request(
            "POST",
            "/api/v1/orders/checkout",
            body={
                "items": [{"product_id": str(product_id), "quantity": 2}],
                "payment_method": "CASH",
                "discount_amount": 0,
            },
        )
        self.assertEqual(checkout_code, 201)
        self.assertEqual(checkout_data["cashier_id"], str(grocery_staff.id))

        # 2. Inventory suggestions -> 200 OK
        suggestion_item = SimpleNamespace(
            product_id=product_id,
            custom_name=None,
            selling_price=Decimal("10000.00"),
            quantity=50,
            store_category=None,
            product=SimpleNamespace(
                barcode="893456000001",
                original_name="Mì Hảo Hảo",
                image_url=None,
            ),
        )
        with patch(
            "app.routers.inventory.InventoryRepository.search_suggestions",
            new=AsyncMock(return_value=[suggestion_item]),
        ):
            sugg_code, sugg_body = await _asgi_request(
                "GET",
                "/api/v1/inventory/suggestions",
                query_string="search=893456",
            )
        self.assertEqual(sugg_code, 200)
        self.assertEqual(sugg_body["count"], 1)

        # 3. Các endpoint nhạy cảm bị chặn 403 đối với GROCERY STAFF
        forbidden_cases = [
            ("GET", "/api/v1/orders", None),
            ("GET", f"/api/v1/orders/{order_id}", None),
            ("GET", "/api/v1/analytics/financial-summary", None),
            ("GET", "/api/v1/analytics/revenue-series", None),
            ("GET", "/api/v1/analytics/operations-summary", None),
            ("GET", "/api/v1/analytics/top-selling-products", None),
            ("GET", "/api/v1/analytics/category-distribution", None),
            ("GET", "/api/v1/inventory", None),
            ("PATCH", f"/api/v1/inventory/{product_id}", {"selling_price": 15000}),
            ("GET", "/api/v1/inventory/categories", None),
            ("GET", "/api/v1/inventory/manual-imports", None),
            (
                "POST",
                "/api/v1/inventory/manual-imports",
                {
                    "supplier_name": "Chợ sỉ",
                    "product_name": "Nước suối",
                    "barcode": "893000111",
                    "quantity": 10,
                    "cost_price": 5000,
                },
            ),
            ("GET", "/api/v1/purchase-orders/suppliers", None),
            (
                "POST",
                "/api/v1/purchase-orders",
                {
                    "supplier_id": str(supplier_store.id),
                    "items": [{"product_id": str(product_id), "quantity": 5}],
                },
            ),
        ]
        for method, path, body in forbidden_cases:
            with self.subTest(method=method, path=path):
                code, _ = await _asgi_request(method, path, body=body)
                self.assertEqual(code, 403)

        # 4. GROCERY STAFF xác nhận nhận hàng (SHIPPING -> RECEIVED) -> 200 OK
        po_id = uuid4()
        po = SimpleNamespace(
            id=po_id,
            grocery_store_id=grocery_store.id,
            supplier_store_id=supplier_store.id,
            created_by=uuid4(),
            status=PurchaseOrderStatus.SHIPPING,
            total_amount=Decimal("100000.00"),
            note=None,
            cancellation_reason=None,
            created_at=datetime.now(timezone.utc),
            received_at=None,
            grocery_store=grocery_store,
            supplier_store=supplier_store,
            items=[
                SimpleNamespace(
                    product_id=product_id,
                    quantity=10,
                    unit_price=Decimal("10000.00"),
                    product=SimpleNamespace(barcode="893456000001", original_name="Mì Hảo Hảo"),
                )
            ],
        )
        added_objs = []

        async def fake_get(model, obj_id):
            if obj_id == grocery_store.id:
                return grocery_store
            if obj_id == supplier_store.id:
                return supplier_store
            return None

        db = SimpleNamespace(
            get=AsyncMock(side_effect=fake_get),
            scalar=AsyncMock(side_effect=[po, None]),
            execute=AsyncMock(
                side_effect=[
                    SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: po.items)),
                    SimpleNamespace(unique=lambda: SimpleNamespace(scalar_one=lambda: po)),
                ]
            ),
            add=MagicMock(side_effect=lambda obj: added_objs.append(obj)),
            commit=AsyncMock(),
        )
        app.dependency_overrides[get_db] = lambda: db
        mock_noti = SimpleNamespace(
            notify_purchase_order_event=AsyncMock(),
            notify_low_stock=AsyncMock(),
        )
        with patch("app.routers.purchase_orders._notification_service", return_value=mock_noti):
            receive_code, receive_body = await _asgi_request(
                "PATCH",
                f"/api/v1/purchase-orders/{po_id}/status",
                body={"status": "RECEIVED"},
            )
        self.assertEqual(receive_code, 200)
        self.assertEqual(receive_body["status"], "RECEIVED")
        self.assertTrue(any(isinstance(obj, StoreInventory) for obj in added_objs))


class SupplierRbacTests(unittest.IsolatedAsyncioTestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    async def test_supplier_staff_production_search_orders_and_blocks_owner_only_actions(self):
        supplier_store = _make_store(store_type=StoreType.SUPPLIER, name="Xưởng Thực Phẩm")
        grocery_store = _make_store(store_type=StoreType.GROCERY, name="Tiệm Minh Anh")
        supplier_staff = _make_user(
            role=UserRole.STAFF,
            store=supplier_store,
            username="supplier_staff",
        )
        product_id = uuid4()

        app.dependency_overrides[get_current_user] = lambda: supplier_staff

        # 1. POST /api/v1/supplier/production -> 200 OK (lưu recorded_by = staff.id)
        inventory = SimpleNamespace(
            id=uuid4(),
            store_id=supplier_store.id,
            product_id=product_id,
            custom_name=None,
            store_category_id=None,
            store_category=None,
            selling_price=Decimal("80000.00"),
            cost_price=Decimal("50000.00"),
            low_stock_threshold=30,
            quantity=100,
            updated_at=datetime.now(timezone.utc),
            product=SimpleNamespace(
                barcode="893456000099",
                original_name="Thùng Mì Sỉ",
                image_url=None,
                category=SimpleNamespace(name="Thực phẩm khô"),
            ),
        )
        added_batches = []
        prod_db = SimpleNamespace(
            get=AsyncMock(return_value=supplier_store),
            execute=AsyncMock(
                side_effect=[
                    SimpleNamespace(unique=lambda: SimpleNamespace(scalar_one_or_none=lambda: inventory)),
                    SimpleNamespace(unique=lambda: SimpleNamespace(scalar_one=lambda: inventory)),
                ]
            ),
            add=MagicMock(side_effect=lambda obj: added_batches.append(obj)),
            commit=AsyncMock(),
            refresh=AsyncMock(),
        )
        app.dependency_overrides[get_db] = lambda: prod_db

        prod_code, prod_body = await _asgi_request(
            "POST",
            "/api/v1/supplier/production",
            body={"product_id": str(product_id), "quantity": 25},
        )
        self.assertEqual(prod_code, 200)
        self.assertEqual(prod_body["stock_quantity"], 125)
        self.assertEqual(len(added_batches), 1)
        self.assertIsInstance(added_batches[0], SupplierProductionBatch)
        self.assertEqual(added_batches[0].recorded_by, supplier_staff.id)

        # 2. GET /api/v1/purchase-orders chỉ trả CONFIRMED & SHIPPING; query PENDING -> []
        confirmed_order = SimpleNamespace(
            id=uuid4(),
            grocery_store_id=grocery_store.id,
            supplier_store_id=supplier_store.id,
            status=PurchaseOrderStatus.CONFIRMED,
            total_amount=Decimal("800000.00"),
            note=None,
            cancellation_reason=None,
            created_at=datetime.now(timezone.utc),
            received_at=None,
            grocery_store=grocery_store,
            supplier_store=supplier_store,
            items=[],
        )
        list_db = SimpleNamespace(
            execute=AsyncMock(
                return_value=SimpleNamespace(
                    unique=lambda: SimpleNamespace(
                        scalars=lambda: SimpleNamespace(all=lambda: [confirmed_order])
                    )
                )
            )
        )
        app.dependency_overrides[get_db] = lambda: list_db

        list_code, list_items = await _asgi_request("GET", "/api/v1/purchase-orders")
        self.assertEqual(list_code, 200)
        self.assertEqual(len(list_items), 1)
        compiled = list_db.execute.await_args.args[0].compile(dialect=postgresql.dialect())
        self.assertIn("purchase_orders.status IN", str(compiled))

        pending_code, pending_items = await _asgi_request(
            "GET",
            "/api/v1/purchase-orders",
            query_string="status=PENDING",
        )
        self.assertEqual(pending_code, 200)
        self.assertEqual(pending_items, [])

        # 3. PATCH /purchase-orders/{id}/status: CONFIRMED -> SHIPPING thành công
        ship_order_id = uuid4()
        ship_order = SimpleNamespace(
            id=ship_order_id,
            grocery_store_id=grocery_store.id,
            supplier_store_id=supplier_store.id,
            created_by=uuid4(),
            status=PurchaseOrderStatus.CONFIRMED,
            total_amount=Decimal("800000.00"),
            note=None,
            cancellation_reason=None,
            created_at=datetime.now(timezone.utc),
            received_at=None,
            grocery_store=grocery_store,
            supplier_store=supplier_store,
            items=[
                SimpleNamespace(
                    product_id=product_id,
                    quantity=10,
                    unit_price=Decimal("80000.00"),
                    product=SimpleNamespace(barcode="893456000099", original_name="Thùng Mì Sỉ"),
                )
            ],
        )

        async def fake_ship_get(model, obj_id):
            if obj_id == grocery_store.id:
                return grocery_store
            if obj_id == supplier_store.id:
                return supplier_store
            return None

        ship_db = SimpleNamespace(
            get=AsyncMock(side_effect=fake_ship_get),
            scalar=AsyncMock(side_effect=[ship_order, inventory]),
            execute=AsyncMock(
                side_effect=[
                    SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: ship_order.items)),
                    SimpleNamespace(unique=lambda: SimpleNamespace(scalar_one=lambda: ship_order)),
                ]
            ),
            commit=AsyncMock(),
        )
        app.dependency_overrides[get_db] = lambda: ship_db
        mock_noti = SimpleNamespace(
            notify_purchase_order_event=AsyncMock(),
            notify_low_stock=AsyncMock(),
        )
        with patch("app.routers.purchase_orders._notification_service", return_value=mock_noti):
            ship_code, ship_body = await _asgi_request(
                "PATCH",
                f"/api/v1/purchase-orders/{ship_order_id}/status",
                body={"status": "SHIPPING"},
            )
        self.assertEqual(ship_code, 200)
        self.assertEqual(ship_body["status"], "SHIPPING")

        # 4. PATCH /purchase-orders/{id}/status: PENDING -> CONFIRMED / CANCELLED bị chặn 403
        for target_status in ("CONFIRMED", "CANCELLED"):
            pending_order = SimpleNamespace(
                id=uuid4(),
                grocery_store_id=grocery_store.id,
                supplier_store_id=supplier_store.id,
                status=PurchaseOrderStatus.PENDING,
            )
            deny_db = SimpleNamespace(scalar=AsyncMock(return_value=pending_order))
            app.dependency_overrides[get_db] = lambda db=deny_db: db
            code, err = await _asgi_request(
                "PATCH",
                f"/api/v1/purchase-orders/{pending_order.id}/status",
                body={"status": target_status},
            )
            self.assertEqual(code, 403)
            self.assertIn("chủ xưởng", err["detail"].lower())

        # 5. Chặn 403 đối với dashboard, tạo SP, kho xưởng, POS của GROCERY
        app.dependency_overrides[get_db] = lambda: SimpleNamespace()
        for method, path, body in [
            ("GET", "/api/v1/supplier/dashboard", None),
            ("POST", "/api/v1/supplier/products", None),
            ("GET", "/api/v1/supplier/inventory", None),
            ("PATCH", f"/api/v1/supplier/inventory/{product_id}", {"wholesale_price": 90000}),
            (
                "PATCH",
                f"/api/v1/supplier/inventory/{product_id}/stock",
                {"quantity": 10, "mode": "absolute"},
            ),
            ("GET", "/api/v1/inventory/categories", None),
            ("POST", "/api/v1/orders/checkout", {"items": [{"product_id": str(product_id), "quantity": 1}]}),
        ]:
            with self.subTest(method=method, path=path):
                code, _ = await _asgi_request(method, path, body=body)
                self.assertEqual(code, 403)

    async def test_supplier_owner_retains_categories_access_but_blocked_from_grocery_pos(self):
        supplier_store = _make_store(store_type=StoreType.SUPPLIER, name="Xưởng Thực Phẩm")
        supplier_owner = _make_user(role=UserRole.OWNER, store=supplier_store, username="sup_owner")
        cat_db = SimpleNamespace(
            execute=AsyncMock(return_value=SimpleNamespace(all=lambda: []))
        )
        app.dependency_overrides[get_current_user] = lambda: supplier_owner
        app.dependency_overrides[get_db] = lambda: cat_db

        # SUPPLIER OWNER vẫn gọi được /inventory/categories (dùng trong màn Tạo SP & Kho xưởng)
        cat_code, cat_body = await _asgi_request("GET", "/api/v1/inventory/categories")
        self.assertEqual(cat_code, 200)
        self.assertEqual(cat_body, {"items": []})

        # SUPPLIER OWNER bị chặn ở POS & Analytics của GROCERY
        pos_code, _ = await _asgi_request(
            "POST",
            "/api/v1/orders/checkout",
            body={"items": [{"product_id": str(uuid4()), "quantity": 1}]},
        )
        self.assertEqual(pos_code, 403)

        analytics_code, _ = await _asgi_request("GET", "/api/v1/analytics/financial-summary")
        self.assertEqual(analytics_code, 403)


if __name__ == "__main__":
    unittest.main()
