from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Optional, List
from uuid import UUID

from app.repository.analytics import AnalyticsRepository
from app.schemas.analytics import (
    FinancialSummaryResponse,
    OperationsSummaryResponse,
    LowStockItem,
    TopSellingProductItem,
    CategoryDistributionItem,
    CategoryDistributionResponse,
    RevenueSeriesPoint,
    RevenueSeriesResponse,
)

# Việt Nam dùng UTC+7 cố định; dùng timezone offset để chạy ổn định trên Windows
# kể cả khi máy chưa có IANA tzdata. PostgreSQL vẫn nhóm bằng Asia/Ho_Chi_Minh.
REPORT_TIMEZONE = timezone(timedelta(hours=7), name="Asia/Ho_Chi_Minh")


def _detect_unit(product_name: str) -> str:
    """Use a generic display unit because products no longer store a unit."""
    return "Sản phẩm"


class AnalyticsService:
    def __init__(self, analytics_repo: AnalyticsRepository):
        self.analytics_repo = analytics_repo

    def _resolve_time_range(
        self,
        time_range: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> tuple[Optional[datetime], Optional[datetime]]:
        """
        Chuẩn hóa khoảng thời gian lọc:
        - Nếu người dùng cung cấp start_date và/hoặc end_date thì ưu tiên sử dụng.
        - Nếu người dùng truyền time_range ('today', 'week', 'month', 'all'):
          + 'today': từ 00:00 của ngày hiện tại đến hiện tại
          + 'week': từ thứ Hai đầu tuần đến hiện tại
          + 'month': từ ngày mùng 1 đầu tháng đến hiện tại
          + 'all' hoặc None: không giới hạn thời gian
        """
        if start_date or end_date:
            normalized_start = (
                start_date.astimezone(REPORT_TIMEZONE)
                if start_date and start_date.tzinfo
                else start_date.replace(tzinfo=REPORT_TIMEZONE) if start_date else None
            )
            normalized_end = (
                end_date.astimezone(REPORT_TIMEZONE)
                if end_date and end_date.tzinfo
                else end_date.replace(tzinfo=REPORT_TIMEZONE) if end_date else None
            )
            if normalized_start and normalized_end and normalized_start > normalized_end:
                raise ValueError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.")
            return normalized_start, normalized_end

        if not time_range or time_range.lower() == "all":
            return None, None

        now = datetime.now(REPORT_TIMEZONE)
        range_lower = time_range.lower()

        if range_lower == "today":
            start = datetime.combine(now.date(), time.min, tzinfo=REPORT_TIMEZONE)
            return start, now

        elif range_lower == "week":
            start_of_week = now.date() - timedelta(days=now.weekday())
            start = datetime.combine(start_of_week, time.min, tzinfo=REPORT_TIMEZONE)
            return start, now

        elif range_lower == "month":
            start_of_month = now.date().replace(day=1)
            start = datetime.combine(start_of_month, time.min, tzinfo=REPORT_TIMEZONE)
            return start, now

        return None, None

    # ---------------------------------------------------------
    # Nghiệp vụ API 1: Doanh thu
    # ---------------------------------------------------------

    async def get_financial_summary(
        self,
        store_id: UUID,
        time_range: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> FinancialSummaryResponse:
        resolved_start, resolved_end = self._resolve_time_range(
            time_range=time_range,
            start_date=start_date,
            end_date=end_date,
        )

        data = await self.analytics_repo.get_financial_summary(
            store_id=store_id,
            start_date=resolved_start,
            end_date=resolved_end,
        )

        total_revenue = data.get("total_revenue", Decimal("0.00"))
        previous_period_revenue = None
        revenue_growth_percent = None
        if resolved_start and resolved_end:
            duration = resolved_end - resolved_start
            previous_end = resolved_start - timedelta(microseconds=1)
            previous_start = previous_end - duration
            previous = await self.analytics_repo.get_financial_summary(
                store_id=store_id,
                start_date=previous_start,
                end_date=previous_end,
            )
            previous_period_revenue = Decimal(str(previous["total_revenue"]))
            if previous_period_revenue > 0:
                revenue_growth_percent = ((Decimal(str(total_revenue)) - previous_period_revenue) / previous_period_revenue * 100).quantize(Decimal("0.01"))

        return FinancialSummaryResponse(
            total_revenue=total_revenue,
            total_discount=data["total_discount"],
            total_orders=data["total_orders"],
            average_order_value=data["average_order_value"],
            total_purchase_cost=data["total_purchase_cost"],
            estimated_period_profit=data["estimated_period_profit"],
            previous_period_revenue=previous_period_revenue,
            revenue_growth_percent=revenue_growth_percent,
        )

    async def get_revenue_series(
        self,
        store_id: UUID,
        time_range: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        granularity: str = "auto",
    ) -> RevenueSeriesResponse:
        resolved_start, resolved_end = self._resolve_time_range(time_range, start_date, end_date)
        if resolved_start is None or resolved_end is None:
            first_sale, last_sale = await self.analytics_repo.get_sales_date_bounds(store_id)
            resolved_start = resolved_start or first_sale
            resolved_end = resolved_end or last_sale
        if resolved_start is None or resolved_end is None:
            return RevenueSeriesResponse(granularity="day", points=[])

        local_start = resolved_start.astimezone(REPORT_TIMEZONE) if resolved_start.tzinfo else resolved_start.replace(tzinfo=REPORT_TIMEZONE)
        local_end = resolved_end.astimezone(REPORT_TIMEZONE) if resolved_end.tzinfo else resolved_end.replace(tzinfo=REPORT_TIMEZONE)
        if local_start > local_end:
            raise ValueError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.")
        days = (local_end.date() - local_start.date()).days + 1
        resolved_granularity = granularity
        if granularity == "auto":
            resolved_granularity = "hour" if days <= 2 else "day" if days <= 60 else "month"

        rows = await self.analytics_repo.get_revenue_series(
            store_id=store_id,
            start_date=resolved_start,
            end_date=resolved_end,
            granularity=resolved_granularity,
        )
        values = {}
        for row in rows:
            row_start = row["period_start"]
            if row_start.tzinfo is None:
                row_start = row_start.replace(tzinfo=REPORT_TIMEZONE)
            values[self._bucket_key(row_start, resolved_granularity)] = row

        cursor = self._floor_bucket(local_start, resolved_granularity)
        last_bucket = self._floor_bucket(local_end, resolved_granularity)
        max_buckets = 500
        if resolved_granularity == "hour":
            estimated_buckets = int((last_bucket - cursor).total_seconds() // 3600) + 1
        elif resolved_granularity == "day":
            estimated_buckets = (last_bucket.date() - cursor.date()).days + 1
        else:
            estimated_buckets = (last_bucket.year - cursor.year) * 12 + (last_bucket.month - cursor.month) + 1
        if estimated_buckets > max_buckets:
            raise ValueError(
                f"Khoảng thời gian quá lớn cho độ phân giải '{resolved_granularity}' (tối đa {max_buckets} mốc)."
            )
        points = []
        while cursor <= last_bucket:
            row = values.get(self._bucket_key(cursor, resolved_granularity))
            label = cursor.strftime("%H:00") if resolved_granularity == "hour" else cursor.strftime("%d/%m") if resolved_granularity == "day" else cursor.strftime("%m/%Y")
            points.append(RevenueSeriesPoint(
                period_start=cursor,
                label=label,
                revenue=Decimal(str(row["revenue"])) if row else Decimal("0.00"),
                orders_count=int(row["orders_count"]) if row else 0,
            ))
            cursor = self._next_bucket(cursor, resolved_granularity)
        return RevenueSeriesResponse(granularity=resolved_granularity, points=points)

    @staticmethod
    def _floor_bucket(value: datetime, granularity: str) -> datetime:
        if granularity == "hour":
            return value.replace(minute=0, second=0, microsecond=0)
        if granularity == "month":
            return value.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        return value.replace(hour=0, minute=0, second=0, microsecond=0)

    @staticmethod
    def _bucket_key(value: datetime, granularity: str) -> tuple[int, ...]:
        if granularity == "hour":
            return value.year, value.month, value.day, value.hour
        if granularity == "month":
            return value.year, value.month
        return value.year, value.month, value.day

    @staticmethod
    def _next_bucket(value: datetime, granularity: str) -> datetime:
        if granularity == "hour":
            return value + timedelta(hours=1)
        if granularity == "month":
            return (value.replace(day=28) + timedelta(days=4)).replace(day=1)
        return value + timedelta(days=1)

    # ---------------------------------------------------------
    # Nghiệp vụ API 2: Số SP khác nhau đã bán, Tổng đơn, Tổng tồn kho, Low stock
    # ---------------------------------------------------------

    async def get_operations_summary(
        self,
        store_id: UUID,
        time_range: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        include_low_stock_items: bool = True,
        low_stock_limit: int = 10,
    ) -> OperationsSummaryResponse:
        resolved_start, resolved_end = self._resolve_time_range(
            time_range=time_range,
            start_date=start_date,
            end_date=end_date,
        )

        distinct_products = await self.analytics_repo.get_total_distinct_products_sold(
            store_id=store_id,
            start_date=resolved_start,
            end_date=resolved_end,
        )

        total_orders = await self.analytics_repo.get_total_orders_sold(
            store_id=store_id,
            start_date=resolved_start,
            end_date=resolved_end,
        )

        total_stock = await self.analytics_repo.get_total_stock_quantity(store_id=store_id)
        low_stock_count = await self.analytics_repo.get_low_stock_count(store_id=store_id)

        low_stock_items = []
        if include_low_stock_items and low_stock_count > 0:
            raw_items = await self.analytics_repo.get_low_stock_items(
                store_id=store_id,
                limit=low_stock_limit,
            )
            low_stock_items = [LowStockItem(**item) for item in raw_items]

        return OperationsSummaryResponse(
            total_distinct_products_sold=distinct_products,
            total_orders_sold=total_orders,
            total_stock_quantity=total_stock,
            low_stock_count=low_stock_count,
            low_stock_items=low_stock_items,
        )

    # ---------------------------------------------------------
    # Nghiệp vụ API 3: Sản phẩm mua nhiều nhất (Top Selling Products)
    # ---------------------------------------------------------

    async def get_top_selling_products(
        self,
        store_id: UUID,
        time_range: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        limit: int = 5,
    ) -> List[TopSellingProductItem]:
        resolved_start, resolved_end = self._resolve_time_range(
            time_range=time_range,
            start_date=start_date,
            end_date=end_date,
        )

        raw_products = await self.analytics_repo.get_top_selling_products(
            store_id=store_id,
            start_date=resolved_start,
            end_date=resolved_end,
            limit=limit,
        )

        if not raw_products:
            return []

        total_top_revenue = sum(p["revenue"] for p in raw_products)

        items: List[TopSellingProductItem] = []
        for p in raw_products:
            # Tỷ trọng đóng góp doanh thu của sản phẩm trong top bán chạy
            if total_top_revenue > 0:
                pct = round(float((p["revenue"] / total_top_revenue) * 100), 1)
                trend_str = f"+{pct}%"
            else:
                trend_str = "+0.0%"

            items.append(
                TopSellingProductItem(
                    id=p["id"],
                    name=p["name"],
                    category=p["category"],
                    sold_count=p["sold_count"],
                    revenue=p["revenue"],
                    stock=p["stock"],
                    unit=_detect_unit(p["name"]),
                    trend=trend_str,
                )
            )

        return items

    # ---------------------------------------------------------
    # Nghiệp vụ API 4: Phân bổ mặt hàng đã bán theo danh mục
    # ---------------------------------------------------------

    async def get_category_distribution(
        self,
        store_id: UUID,
        time_range: Optional[str] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> CategoryDistributionResponse:
        resolved_start, resolved_end = self._resolve_time_range(
            time_range=time_range,
            start_date=start_date,
            end_date=end_date,
        )

        raw_categories = await self.analytics_repo.get_category_distribution(
            store_id=store_id,
            start_date=resolved_start,
            end_date=resolved_end,
        )

        if not raw_categories:
            return CategoryDistributionResponse(
                total_products=0,
                categories=[],
                business_insight="Chưa có dữ liệu bán hàng trong kỳ này. Dữ liệu sẽ tự động xuất hiện khi có đơn bán lẻ đầu tiên.",
            )

        total_distinct = sum(c["distinct_count"] for c in raw_categories)
        total_revenue = sum(c["revenue"] for c in raw_categories)

        # Bảng màu đại diện Tailwind CSS
        palette = [
            "bg-blue-500",
            "bg-emerald-500",
            "bg-amber-500",
            "bg-purple-500",
            "bg-rose-500",
            "bg-indigo-500",
            "bg-teal-500",
            "bg-cyan-500",
        ]

        category_items: List[CategoryDistributionItem] = []
        for idx, cat in enumerate(raw_categories):
            percent = (
                round((cat["distinct_count"] / total_distinct) * 100, 1)
                if total_distinct > 0
                else 0.0
            )
            color = palette[idx % len(palette)]
            category_items.append(
                CategoryDistributionItem(
                    name=cat["name"],
                    distinct_count=cat["distinct_count"],
                    percent=percent,
                    color=color,
                )
            )

        # Xây dựng gợi ý kinh doanh thông minh tự động (Business Insight) theo doanh thu
        top_by_revenue = sorted(raw_categories, key=lambda c: c["revenue"], reverse=True)
        if len(top_by_revenue) >= 2 and total_revenue > 0:
            top2_revenue = top_by_revenue[0]["revenue"] + top_by_revenue[1]["revenue"]
            lead_pct = round(float((top2_revenue / total_revenue) * 100))
            insight = (
                f"Các mặt hàng {top_by_revenue[0]['name']} & {top_by_revenue[1]['name']} chiếm {lead_pct}% "
                f"doanh số bán lẻ. Nên nhập thêm tồn kho an toàn trước cuối tuần."
            )
        elif len(top_by_revenue) == 1:
            insight = (
                f"Hiện tại 100% doanh số tập trung vào ngành {top_by_revenue[0]['name']}. "
                f"Bạn nên cân nhắc mở rộng thêm các mặt hàng đồ uống hoặc ăn vặt để đa dạng hóa nguồn thu."
            )
        else:
            insight = "Dữ liệu ngành hàng đang được tổng hợp và phân tích theo thời gian thực."

        return CategoryDistributionResponse(
            total_products=total_distinct,
            categories=category_items,
            business_insight=insight,
        )
