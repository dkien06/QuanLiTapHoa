import unittest
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

from sqlalchemy.dialects import postgresql

from app.models.enums import PurchaseOrderStatus
from app.repository.supplier_dashboard import SupplierDashboardRepository


class SupplierDashboardRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_monthly_order_value_query_is_supplier_and_period_scoped(self):
        store_id = uuid4()
        start_at = datetime(2026, 11, 1, tzinfo=timezone.utc)
        end_at = datetime(2026, 11, 30, 5, tzinfo=timezone.utc)
        db = SimpleNamespace(execute=AsyncMock(return_value=SimpleNamespace(
            scalar_one=lambda: Decimal("128000.00"),
        )))

        result = await SupplierDashboardRepository(db).get_monthly_order_value(
            store_id, start_at, end_at
        )

        self.assertEqual(result, Decimal("128000.00"))
        statement = db.execute.await_args.args[0]
        compiled = statement.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("purchase_orders.supplier_store_id", sql)
        self.assertIn("purchase_orders.created_at >=", sql)
        self.assertIn("purchase_orders.created_at <", sql)
        self.assertIn("purchase_orders.status !=", sql)
        self.assertIn(store_id, compiled.params.values())
        self.assertIn(start_at, compiled.params.values())
        self.assertIn(end_at, compiled.params.values())
        self.assertIn(PurchaseOrderStatus.CANCELLED.value, compiled.params.values())

    async def test_open_orders_query_filters_open_statuses_and_limits_to_four(self):
        store_id = uuid4()
        db = SimpleNamespace(execute=AsyncMock(return_value=SimpleNamespace(all=lambda: [])))

        result = await SupplierDashboardRepository(db).get_open_orders(store_id)

        self.assertEqual(result, [])
        statement = db.execute.await_args.args[0]
        compiled = statement.compile(dialect=postgresql.dialect())
        sql = str(compiled)
        self.assertIn("purchase_orders.supplier_store_id", sql)
        self.assertIn("purchase_orders.status IN", sql)
        self.assertIn("ORDER BY purchase_orders.created_at DESC", sql)
        self.assertIn("LIMIT", sql)
        self.assertIn(store_id, compiled.params.values())
        self.assertEqual(compiled.params["param_1"], 4)
        status_params = next(
            value for value in compiled.params.values()
            if isinstance(value, list)
        )
        self.assertEqual(
            status_params,
            [
                PurchaseOrderStatus.PENDING,
                PurchaseOrderStatus.CONFIRMED,
                PurchaseOrderStatus.SHIPPING,
            ],
        )


if __name__ == "__main__":
    unittest.main()
