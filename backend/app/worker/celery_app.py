from celery import Celery
from celery.schedules import crontab

from app.core.config import settings
from app.core.database import SessionLocal
from app.services.reminder_service import run_scheduled_reminders

celery_app = Celery(
    "subtrack_worker",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)

beat_schedule = (
    {
        "daily-in-app-reminders": {
            "task": "app.worker.celery_app.run_daily_in_app_reminders_task",
            "schedule": crontab(hour=9, minute=0),
        }
    }
    if settings.scheduled_reminders_enabled
    else {}
)

celery_app.conf.update(
    timezone="Asia/Kolkata",
    enable_utc=True,
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    beat_schedule=beat_schedule,
)


@celery_app.task(name="app.worker.celery_app.run_daily_in_app_reminders_task")
def run_daily_in_app_reminders_task() -> dict[str, int]:
    if not settings.scheduled_reminders_enabled:
        return {"disabled": 1, "evaluated": 0, "sent": 0, "skipped": 0}
    db = SessionLocal()
    try:
        return run_scheduled_reminders(db)
    finally:
        db.close()
