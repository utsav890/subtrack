from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_super_admin
from app.models.group import Group
from app.models.user import User
from app.schemas.auth import UserResponse

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=list[UserResponse])
def list_users(
    current_user: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    """List all users (super admin only)."""
    users = db.query(User).order_by(User.created_at.desc()).all()
    return [UserResponse.model_validate(u) for u in users]


@router.get("/expenses")
def list_all_expenses(
    current_user: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    """List all expenses (super admin only).

    Expense model not yet implemented in the Python backend — returns empty list.
    """
    return []


@router.get("/settlements")
def list_all_settlements(
    current_user: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    """List all settlements (super admin only).

    Settlement model not yet implemented in the Python backend — returns empty list.
    """
    return []


@router.get("/dashboard")
def admin_dashboard(
    current_user: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    """Admin dashboard statistics (super admin only)."""
    total_users = db.query(User).count()
    total_groups = db.query(Group).count()

    return {
        "totalUsers": total_users,
        "totalGroups": total_groups,
        "totalExpenses": 0,
        "totalAmount": 0,
        "pendingSettlements": 0,
        "completedSettlements": 0,
    }
