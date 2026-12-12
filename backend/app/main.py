from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.analytics import router as analytics_router
from app.api.auth import router as auth_router
from app.api.billing import router as billing_router
from app.api.groups import router as groups_router
from app.api.payments import router as payments_router
from app.api.reminders import router as reminders_router
from app.api.subscriptions import router as subscriptions_router
from app.core.config import settings

is_prod = settings.ENVIRONMENT == "production"

app = FastAPI(
    title="SubTrack API",
    version="0.3.0-phase3a",
    description="Authentication, groups, memberships, and invitations for SubTrack.",
    redirect_slashes=False,
    docs_url=None if is_prod else "/docs",
    redoc_url=None if is_prod else "/redoc",
    openapi_url=None if is_prod else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
    )
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Internal server error."},
    )


@app.get("/health", tags=["health"])
def health():
    return {
        "status": "ok",
        "scheduled_reminders_enabled": settings.scheduled_reminders_enabled,
    }


app.include_router(auth_router)
app.include_router(groups_router)
app.include_router(subscriptions_router)
app.include_router(billing_router)
app.include_router(payments_router)
app.include_router(reminders_router)
app.include_router(analytics_router)
