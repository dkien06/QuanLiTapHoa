from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import require_supplier_owner
from app.models.user import User
from app.schemas.supplier_dashboard import SupplierDashboardResponse
from app.services.supplier_dashboard import SupplierDashboardService


router = APIRouter(prefix="/supplier", tags=["Supplier Dashboard"])


@router.get("/dashboard", response_model=SupplierDashboardResponse)
async def get_supplier_dashboard(
    current_user: User = Depends(require_supplier_owner),
    db: AsyncSession = Depends(get_db),
) -> SupplierDashboardResponse:
    """Return dashboard metrics and up to four open orders for the signed-in supplier."""
    return await SupplierDashboardService(db).get_dashboard(current_user.store_id)
