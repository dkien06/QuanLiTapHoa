from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.routers.auth import router as auth_router
from app.routers.analytics import router as analytics_router
from app.routers.pos import router as pos_router
from app.routers.inventory import router as inventory_router
from app.routers.supplier_dashboard import router as supplier_dashboard_router
from app.routers.supplier_products import router as supplier_products_router
from app.routers.supplier_inventory import router as supplier_inventory_router
from app.routers.categories import router as categories_router
from app.routers.supplier_production import router as supplier_production_router
from app.routers.purchase_orders import router as purchase_orders_router
from app.routers.notifications import router as notifications_router
from app.routers.settings import router as settings_router
from app.routers.staff import router as staff_router

app = FastAPI(title="Grocery Management API")

app.include_router(auth_router, prefix="/api/v1")
app.include_router(analytics_router, prefix="/api/v1")
app.include_router(pos_router, prefix="/api/v1")
app.include_router(inventory_router, prefix="/api/v1")
app.include_router(supplier_dashboard_router, prefix="/api/v1")
app.include_router(supplier_products_router, prefix="/api/v1")
app.include_router(supplier_inventory_router, prefix="/api/v1")
app.include_router(categories_router, prefix="/api/v1")
app.include_router(supplier_production_router, prefix="/api/v1")
app.include_router(purchase_orders_router, prefix="/api/v1")
app.include_router(notifications_router, prefix="/api/v1")
app.include_router(settings_router, prefix="/api/v1")
app.include_router(staff_router, prefix="/api/v1")

uploads_directory = Path(__file__).resolve().parents[1] / "uploads"
uploads_directory.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_directory), name="uploads")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {"message": "Hello World"}

