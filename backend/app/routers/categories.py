from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.product import Category
from app.models.user import User
from app.schemas.category import CategoryOption, CategoryOptionList


router = APIRouter(prefix="/categories", tags=["Categories"])


@router.get("", response_model=CategoryOptionList)
async def list_system_categories(
    _current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CategoryOptionList:
    categories = (await db.scalars(select(Category).order_by(Category.name))).all()
    return CategoryOptionList(items=[CategoryOption(id=item.id, name=item.name) for item in categories])
