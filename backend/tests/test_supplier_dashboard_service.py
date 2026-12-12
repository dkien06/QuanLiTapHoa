import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi import HTTPException

from app.models.enums import PurchaseOrderStatus, StoreType
from app.schemas.supplier_dashboard import SupplierDashboardResponse
from app.services.supplier_dashboard import SupplierDashboardService


class SupplierDashboardServiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_dashboard_returns_metrics_and_latest_open_order_data(self):
        store_id = uuid4()
        product_id = uuid4()
        order_id = uuid4()
        db = SimpleNamespace(get=AsyncMock(return_value=SimpleNamespace(store_type=StoreType.SUPPLIER)))
        order_item = SimpleNamespace(
            product_id=product_id,
            product=SimpleNamespace(original_name="Gạo thơm", barcode="893000001"),
            quantity=3,
            unit_price=Decimal("12500.00"),
        )
        order = SimpleNamespace(
            id=order_id,
            status=PurchaseOrderStatus.PENDING,
            created_at=datetime(2026, 11, 29, 8, 30),
            total_amount=Decimal("37500.00"),
            items=[order_item],
        )
        repository = SimpleNamespace(
            get_order_count=AsyncMock(side_effect=[2, 4, 1]),
            get_total_stock=AsyncMock(return_value=48),
            get_monthly_order_value=AsyncMock(return_value=Decimal("250000.00")),
            get_open_orders=AsyncMock(return_value=[(order, "Tạp hóa An Bình")]),
        )

        with patch(
            "app.services.supplier_dashboard.SupplierDashboardRepository",
            return_value=repository,
        ):
            result = await SupplierDashboardService(db).get_dashboard(store_id)

        self.assertIsInstance(result, SupplierDashboardResponse)
        self.assertEqual(result.pending_orders, 2)
        self.assertEqual(result.confirmed_orders, 4)
        self.assertEqual(result.shipping_orders, 1)
        self.assertEqual(result.total_stock_quantity, 48)
        self.assertEqual(result.monthly_order_value, Decimal("250000.00"))
        self.assertEqual(len(result.open_orders), 1)
        self.assertEqual(result.open_orders[0].id, order_id)
        self.assertEqual(result.open_orders[0].retailer_name, "Tạp hóa An Bình")
        self.assertEqual(result.open_orders[0].items[0].name, "Gạo thơm")
        self.assertEqual(result.open_orders[0].items[0].subtotal, Decimal("37500.00"))

        repository.get_monthly_order_value.assert_awaited_once()
        _, start_at, end_at = repository.get_monthly_order_value.await_args.args
        month_start_local = start_at.astimezone(timezone(timedelta(hours=7)))
        self.assertEqual(month_start_local.day, 1)
        self.assertEqual(month_start_local.hour, 0)
        self.assertLess(start_at, end_at)
        self.assertEqual(start_at.utcoffset().total_seconds(), 0)
        repository.get_open_orders.assert_awaited_once_with(store_id)

    async def test_dashboard_handles_no_orders_and_zero_stock(self):
        store_id = uuid4()
        db = SimpleNamespace(get=AsyncMock(return_value=SimpleNamespace(store_type=StoreType.SUPPLIER)))
        repository = SimpleNamespace(
            get_order_count=AsyncMock(side_effect=[0, 0, 0]),
            get_total_stock=AsyncMock(return_value=0),
            get_monthly_order_value=AsyncMock(return_value=Decimal("0.00")),
            get_open_orders=AsyncMock(return_value=[]),
        )

        with patch(
            "app.services.supplier_dashboard.SupplierDashboardRepository",
            return_value=repository,
        ):
            result = await SupplierDashboardService(db).get_dashboard(store_id)

        self.assertEqual(result.pending_orders, 0)
        self.assertEqual(result.total_stock_quantity, 0)
        self.assertEqual(result.monthly_order_value, Decimal("0.00"))
        self.assertEqual(result.open_orders, [])

    async def test_non_supplier_store_is_forbidden(self):
        store_id = uuid4()
        db = SimpleNamespace(get=AsyncMock(return_value=SimpleNamespace(store_type=StoreType.GROCERY)))
        repository = SimpleNamespace(
            get_order_count=AsyncMock(),
            get_total_stock=AsyncMock(),
            get_monthly_order_value=AsyncMock(),
            get_open_orders=AsyncMock(),
        )

        with patch(
            "app.services.supplier_dashboard.SupplierDashboardRepository",
            return_value=repository,
        ):
            with self.assertRaises(HTTPException) as raised:
                await SupplierDashboardService(db).get_dashboard(store_id)

        self.assertEqual(raised.exception.status_code, 403)
        repository.get_order_count.assert_not_awaited()
        repository.get_open_orders.assert_not_awaited()

    async def test_missing_store_is_forbidden(self):
        db = SimpleNamespace(get=AsyncMock(return_value=None))
        repository = SimpleNamespace(
            get_order_count=AsyncMock(),
            get_total_stock=AsyncMock(),
            get_monthly_order_value=AsyncMock(),
            get_open_orders=AsyncMock(),
        )

        with patch(
            "app.services.supplier_dashboard.SupplierDashboardRepository",
            return_value=repository,
        ):
            with self.assertRaises(HTTPException) as raised:
                await SupplierDashboardService(db).get_dashboard(uuid4())

        self.assertEqual(raised.exception.status_code, 403)
        repository.get_order_count.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
