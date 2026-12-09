import unittest
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy.dialects import postgresql

from app.models.enums import (
    NotificationType,
    PaymentMethod,
    PurchaseOrderStatus,
    UserRole,
)
from app.models.notification import Notification
from app.repository.notification import NotificationRepository
from app.schemas.order import CheckoutItemRequest, CheckoutRequest
from app.services.notification import NotificationService
from app.services.order import OrderService


def _make_user(
    *,
    role: UserRole = UserRole.OWNER,
    is_active: bool = True,
    store_id=None,
    user_id=None,
):
    return SimpleNamespace(
        id=user_id or uuid4(),
        store_id=store_id or uuid4(),
        role=role,
        is_active=is_active,
        full_name="Người dùng test",
    )


def _make_notification(
    *,
    user_id=None,
    noti_type: NotificationType = NotificationType.LOW_STOCK,
    is_read: bool = False,
    purchase_order_id=None,
    store_inventory_id=None,
):
    return SimpleNamespace(
        id=uuid4(),
        user_id=user_id or uuid4(),
        type=noti_type,
        title="Tiêu đề thông báo",
        content="Nội dung thông báo",
        purchase_order_id=purchase_order_id,
        store_inventory_id=store_inventory_id,
        is_read=is_read,
        created_at=datetime.now(timezone.utc),
    )


class NotificationRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_list_by_user_filters_unread_and_orders_desc(self):
        user_id = uuid4()
        sample_item = _make_notification(user_id=user_id, store_inventory_id=uuid4())
        count_result = SimpleNamespace(scalar=lambda: 1)
        list_result = SimpleNamespace(
            scalars=lambda: SimpleNamespace(all=lambda: [sample_item])
        )
        db = SimpleNamespace(execute=AsyncMock(side_effect=[count_result, list_result]))

        items, total = await NotificationRepository(db).list_by_user(
            user_id=user_id,
            unread_only=True,
            page=2,
            page_size=10,
        )

        self.assertEqual(total, 1)
        self.assertEqual(items, [sample_item])
        self.assertEqual(db.execute.await_count, 2)

        list_stmt = db.execute.await_args_list[1].args[0]
        compiled = list_stmt.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("notifications.user_id =", sql)
        self.assertIn("notifications.is_read IS false", sql)
        self.assertIn("ORDER BY notifications.created_at DESC", sql)
        self.assertIn("LIMIT", sql)
        self.assertIn("OFFSET", sql)
        self.assertIn(user_id, compiled.params.values())

    async def test_mark_all_as_read_scopes_to_user_and_returns_rowcount(self):
        user_id = uuid4()
        db = SimpleNamespace(execute=AsyncMock(return_value=SimpleNamespace(rowcount=4)))

        updated = await NotificationRepository(db).mark_all_as_read(user_id)

        self.assertEqual(updated, 4)
        stmt = db.execute.await_args.args[0]
        compiled = stmt.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("UPDATE notifications SET is_read=", sql)
        self.assertIn("notifications.user_id =", sql)
        self.assertIn("notifications.is_read IS false", sql)
        self.assertIn(user_id, compiled.params.values())

    async def test_get_unread_low_stock_user_ids_short_circuits_on_empty_users(self):
        db = SimpleNamespace(execute=AsyncMock())

        result = await NotificationRepository(db).get_unread_low_stock_user_ids(
            store_inventory_id=uuid4(),
            user_ids=[],
        )

        self.assertEqual(result, set())
        db.execute.assert_not_awaited()

    async def test_get_unread_low_stock_user_ids_queries_low_stock_unread(self):
        inv_id = uuid4()
        uid_1 = uuid4()
        uid_2 = uuid4()
        db = SimpleNamespace(
            execute=AsyncMock(
                return_value=SimpleNamespace(
                    scalars=lambda: SimpleNamespace(all=lambda: [uid_1])
                )
            )
        )

        result = await NotificationRepository(db).get_unread_low_stock_user_ids(
            store_inventory_id=inv_id,
            user_ids=[uid_1, uid_2],
        )

        self.assertEqual(result, {uid_1})
        stmt = db.execute.await_args.args[0]
        compiled = stmt.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("notifications.type =", sql)
        self.assertIn("notifications.store_inventory_id =", sql)
        self.assertIn("notifications.is_read IS false", sql)
        self.assertIn(inv_id, compiled.params.values())
        self.assertIn(NotificationType.LOW_STOCK, compiled.params.values())


class NotificationServiceTests(unittest.IsolatedAsyncioTestCase):
    def _build_service(self, *, session_new=None):
        db = SimpleNamespace(
            commit=AsyncMock(),
            new=set(session_new) if session_new else set(),
        )
        notification_repo = SimpleNamespace(
            db=db,
            add_notifications=MagicMock(),
            list_by_user=AsyncMock(return_value=([], 0)),
            count_unread=AsyncMock(return_value=0),
            mark_as_read=AsyncMock(return_value=None),
            mark_all_as_read=AsyncMock(return_value=0),
            get_unread_low_stock_by_inventory=AsyncMock(return_value=[]),
            get_unread_low_stock_user_ids=AsyncMock(return_value=set()),
        )
        user_repo = SimpleNamespace(
            get_by_store_id=AsyncMock(return_value=[]),
        )
        service = NotificationService(
            notification_repo=notification_repo,
            user_repo=user_repo,
        )
        return service, notification_repo, user_repo, db

    async def test_notify_low_stock_sends_to_active_owner_with_valid_reference(self):
        store_id = uuid4()
        owner = _make_user(role=UserRole.OWNER, is_active=True, store_id=store_id)
        staff = _make_user(role=UserRole.STAFF, is_active=True, store_id=store_id)
        inactive_owner = _make_user(role=UserRole.OWNER, is_active=False, store_id=store_id)
        inventory = SimpleNamespace(id=uuid4(), quantity=3, low_stock_threshold=10)

        service, noti_repo, user_repo, db = self._build_service()
        user_repo.get_by_store_id.return_value = [owner, staff, inactive_owner]

        created = await service.notify_low_stock(
            store_id=store_id,
            inventory=inventory,
            product_name="Mì Hảo Hảo",
        )

        self.assertEqual(len(created), 1)
        noti = created[0]
        self.assertIsInstance(noti, Notification)
        self.assertEqual(noti.user_id, owner.id)
        self.assertEqual(noti.type, NotificationType.LOW_STOCK)
        self.assertEqual(noti.store_inventory_id, inventory.id)
        self.assertIsNone(noti.purchase_order_id)
        self.assertEqual(noti.title, "Cảnh báo sắp hết hàng")
        self.assertIn("Mì Hảo Hảo", noti.content)
        noti_repo.add_notifications.assert_called_once_with(created)
        db.commit.assert_not_awaited()

    async def test_notify_low_stock_uses_out_of_stock_title_when_zero(self):
        store_id = uuid4()
        owner = _make_user(role=UserRole.OWNER, is_active=True, store_id=store_id)
        inventory = SimpleNamespace(id=uuid4(), quantity=0, low_stock_threshold=5)

        service, _, user_repo, _ = self._build_service()
        user_repo.get_by_store_id.return_value = [owner]

        created = await service.notify_low_stock(
            store_id=store_id,
            inventory=inventory,
            product_name="Sữa tươi Vinamilk",
        )

        self.assertEqual(len(created), 1)
        self.assertEqual(created[0].title, "Cảnh báo hết hàng")
        self.assertIn("đã hết hàng", created[0].content)

    async def test_notify_low_stock_updates_existing_unread_alert_without_duplicating(self):
        store_id = uuid4()
        owner = _make_user(role=UserRole.OWNER, is_active=True, store_id=store_id)
        inventory = SimpleNamespace(id=uuid4(), quantity=20, low_stock_threshold=35)
        existing_noti = _make_notification(
            user_id=owner.id,
            noti_type=NotificationType.LOW_STOCK,
            store_inventory_id=inventory.id,
            is_read=False,
        )
        existing_noti.content = "Sản phẩm 'Coca-Cola' chỉ còn 30 món trong kho (Ngưỡng cảnh báo: 35)."

        service, noti_repo, user_repo, _ = self._build_service()
        user_repo.get_by_store_id.return_value = [owner]
        noti_repo.get_unread_low_stock_by_inventory.return_value = [existing_noti]

        created = await service.notify_low_stock(
            store_id=store_id,
            inventory=inventory,
            product_name="Coca-Cola",
        )

        self.assertEqual(created, [])
        noti_repo.add_notifications.assert_not_called()
        self.assertIn("chỉ còn 20 món", existing_noti.content)
        self.assertEqual(existing_noti.title, "Cảnh báo sắp hết hàng")

    async def test_notify_low_stock_updates_duplicate_in_same_uncommitted_session(self):
        store_id = uuid4()
        owner = _make_user(role=UserRole.OWNER, is_active=True, store_id=store_id)
        inventory = SimpleNamespace(id=uuid4(), quantity=0, low_stock_threshold=10)
        pending_noti = Notification(
            user_id=owner.id,
            type=NotificationType.LOW_STOCK,
            title="Cảnh báo sắp hết hàng",
            content="Existing pending",
            purchase_order_id=None,
            store_inventory_id=inventory.id,
            is_read=False,
        )

        service, noti_repo, user_repo, _ = self._build_service(session_new=[pending_noti])
        user_repo.get_by_store_id.return_value = [owner]

        created = await service.notify_low_stock(
            store_id=store_id,
            inventory=inventory,
            product_name="Coca-Cola",
        )

        self.assertEqual(created, [])
        noti_repo.add_notifications.assert_not_called()
        self.assertEqual(pending_noti.title, "Cảnh báo hết hàng")
        self.assertIn("đã hết hàng", pending_noti.content)

    async def test_notify_purchase_order_event_routes_all_five_statuses_correctly(self):
        grocery_store_id = uuid4()
        supplier_store_id = uuid4()
        grocery_owner = _make_user(role=UserRole.OWNER, store_id=grocery_store_id)
        grocery_staff = _make_user(role=UserRole.STAFF, store_id=grocery_store_id)
        supplier_owner = _make_user(role=UserRole.OWNER, store_id=supplier_store_id)

        order = SimpleNamespace(
            id=uuid4(),
            grocery_store_id=grocery_store_id,
            supplier_store_id=supplier_store_id,
            created_by=grocery_staff.id,
            total_amount=Decimal("250000.00"),
            cancellation_reason="Hết hàng tại xưởng",
        )

        cases = [
            (PurchaseOrderStatus.PENDING, grocery_staff, {supplier_owner.id}, "Đơn đặt hàng mới"),
            (PurchaseOrderStatus.CONFIRMED, supplier_owner, {grocery_owner.id, grocery_staff.id}, "đã được xác nhận"),
            (PurchaseOrderStatus.SHIPPING, supplier_owner, {grocery_owner.id, grocery_staff.id}, "đang được giao"),
            (PurchaseOrderStatus.CANCELLED, supplier_owner, {grocery_owner.id, grocery_staff.id}, "đã bị hủy"),
            (PurchaseOrderStatus.RECEIVED, grocery_owner, {supplier_owner.id}, "đã giao thành công"),
        ]

        for target_status, actor, expected_recipients, expected_title_fragment in cases:
            with self.subTest(status=target_status.value):
                service, noti_repo, user_repo, db = self._build_service()

                async def _get_users(sid):
                    if sid == supplier_store_id:
                        return [supplier_owner]
                    return [grocery_owner, grocery_staff]

                user_repo.get_by_store_id.side_effect = _get_users

                created = await service.notify_purchase_order_event(
                    order=order,
                    target_status=target_status,
                    actor=actor,
                    grocery_store_name="Tạp Hóa Thành Long",
                    supplier_store_name="Xưởng Acecook",
                )

                self.assertEqual({n.user_id for n in created}, expected_recipients)
                for noti in created:
                    self.assertEqual(noti.type, NotificationType.PO_STATUS_CHANGED)
                    self.assertEqual(noti.purchase_order_id, order.id)
                    self.assertIsNone(noti.store_inventory_id)
                    self.assertIn(expected_title_fragment, noti.title)
                    if target_status == PurchaseOrderStatus.CANCELLED:
                        self.assertIn("Hết hàng tại xưởng", noti.content)
                noti_repo.add_notifications.assert_called_once_with(created)
                db.commit.assert_not_awaited()

    async def test_mark_read_raises_404_for_other_users_notification(self):
        user_a = _make_user()
        service, noti_repo, _, db = self._build_service()
        noti_repo.mark_as_read.return_value = None

        with self.assertRaises(HTTPException) as ctx:
            await service.mark_read(user_a, uuid4())

        self.assertEqual(ctx.exception.status_code, 404)
        db.commit.assert_not_awaited()

    async def test_mark_read_commits_when_notification_belongs_to_user(self):
        user_a = _make_user()
        noti = _make_notification(user_id=user_a.id, is_read=True, store_inventory_id=uuid4())
        service, noti_repo, _, db = self._build_service()
        noti_repo.mark_as_read.return_value = noti

        response = await service.mark_read(user_a, noti.id)

        self.assertEqual(response.id, noti.id)
        self.assertTrue(response.is_read)
        db.commit.assert_awaited_once()

    async def test_mark_all_read_returns_updated_count_and_commits(self):
        user_a = _make_user()
        service, noti_repo, _, db = self._build_service()
        noti_repo.mark_all_as_read.return_value = 5

        response = await service.mark_all_read(user_a)

        self.assertEqual(response.updated_count, 5)
        noti_repo.mark_all_as_read.assert_awaited_once_with(user_a.id)
        db.commit.assert_awaited_once()

    async def test_list_notifications_computes_pagination_and_unread_count(self):
        user_a = _make_user()
        noti = _make_notification(
            user_id=user_a.id,
            noti_type=NotificationType.PO_STATUS_CHANGED,
            purchase_order_id=uuid4(),
        )
        service, noti_repo, _, _ = self._build_service()
        noti_repo.list_by_user.return_value = ([noti], 25)
        noti_repo.count_unread.return_value = 3

        response = await service.list_notifications(
            current_user=user_a,
            unread_only=False,
            page=1,
            page_size=10,
        )

        self.assertEqual(response.total, 25)
        self.assertEqual(response.unread_count, 3)
        self.assertEqual(response.total_pages, 3)
        self.assertEqual(len(response.items), 1)
        self.assertEqual(response.items[0].id, noti.id)


class OrderServiceNotificationIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_checkout_triggers_notify_low_stock_before_commit(self):
        store_id = uuid4()
        product_id = uuid4()
        staff_cashier = _make_user(role=UserRole.STAFF, store_id=store_id)
        inventory = SimpleNamespace(
            id=uuid4(),
            product_id=product_id,
            custom_name="Mì Hảo Hảo",
            product=SimpleNamespace(original_name="Mì Hảo Hảo"),
            quantity=11,
            selling_price=Decimal("4500.00"),
            low_stock_threshold=10,
        )

        created_order_holder = {}

        def _add_order(order):
            order.id = uuid4()
            order.created_at = datetime.now(timezone.utc)
            created_order_holder["order"] = order

        db = SimpleNamespace(
            flush=AsyncMock(),
            commit=AsyncMock(),
            refresh=AsyncMock(),
        )
        order_repo = SimpleNamespace(
            db=db,
            add_order=MagicMock(side_effect=_add_order),
            add_order_items=MagicMock(),
            get_inventory_for_update=AsyncMock(return_value=inventory),
        )
        notification_service = SimpleNamespace(
            notify_low_stock=AsyncMock(return_value=[]),
        )

        order_service = OrderService(
            order_repo=order_repo,
            notification_service=notification_service,
        )
        request = CheckoutRequest(
            items=[CheckoutItemRequest(product_id=product_id, quantity=2)],
            payment_method=PaymentMethod.CASH,
            discount_amount=Decimal("0.00"),
        )

        response = await order_service.checkout(staff_cashier, request)

        self.assertEqual(inventory.quantity, 9)
        self.assertEqual(response.total_amount, Decimal("9000.00"))
        notification_service.notify_low_stock.assert_awaited_once_with(
            store_id=store_id,
            inventory=inventory,
            product_name="Mì Hảo Hảo",
        )
        db.commit.assert_awaited_once()

    async def test_checkout_does_not_notify_when_discount_validation_fails(self):
        store_id = uuid4()
        product_id = uuid4()
        cashier = _make_user(role=UserRole.STAFF, store_id=store_id)
        inventory = SimpleNamespace(
            id=uuid4(),
            product_id=product_id,
            custom_name="Coca-Cola",
            product=SimpleNamespace(original_name="Coca-Cola"),
            quantity=2,
            selling_price=Decimal("10000.00"),
            low_stock_threshold=5,
        )
        db = SimpleNamespace(
            flush=AsyncMock(),
            commit=AsyncMock(),
            refresh=AsyncMock(),
        )
        order_repo = SimpleNamespace(
            db=db,
            add_order=MagicMock(),
            add_order_items=MagicMock(),
            get_inventory_for_update=AsyncMock(return_value=inventory),
        )
        notification_service = SimpleNamespace(
            notify_low_stock=AsyncMock(return_value=[]),
        )

        order_service = OrderService(
            order_repo=order_repo,
            notification_service=notification_service,
        )
        request = CheckoutRequest(
            items=[CheckoutItemRequest(product_id=product_id, quantity=1)],
            payment_method=PaymentMethod.CASH,
            discount_amount=Decimal("20000.00"),
        )

        with self.assertRaises(HTTPException) as ctx:
            await order_service.checkout(cashier, request)

        self.assertEqual(ctx.exception.status_code, 422)
        notification_service.notify_low_stock.assert_not_awaited()
        db.commit.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
