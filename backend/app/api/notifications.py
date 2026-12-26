"""In-app notification endpoints with smart alert evaluation and category filtering."""

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import get_accessible_house_ids, get_current_user, get_optional_org_id_header
from app.database.session import get_db
from app.models.entities import Notification, Profile
from app.schemas.schemas import NotificationOut
from app.services.notification_service import evaluate_smart_alerts

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("", response_model=list[NotificationOut])
def list_notifications(
    unread_only: bool = False,
    category: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    refresh_alerts: bool = Query(default=True),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if refresh_alerts and current_user.role != "tenant":
        house_ids = get_accessible_house_ids(db, current_user, organization_id=header_org_id)
        if house_ids:
            evaluate_smart_alerts(db, house_ids=house_ids)
            db.commit()

    query = db.query(Notification).filter(Notification.user_id == current_user.id)
    if unread_only:
        query = query.filter(Notification.is_read.is_(False))
    if category:
        query = query.filter(Notification.category == category)
    if severity:
        query = query.filter(Notification.severity == severity)
    return query.order_by(Notification.created_at.desc()).limit(100).all()


@router.post("/evaluate")
def trigger_smart_alert_evaluation(
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Explicitly run smart water-quality, IoT, and treatment alert checks."""
    if current_user.role == "tenant":
        return {"evaluated": 0, "message": "Smart evaluation skipped for read-only viewer role."}
    house_ids = get_accessible_house_ids(db, current_user, organization_id=header_org_id)
    if not house_ids:
        return {"evaluated": 0, "message": "No accessible facilities for smart alert evaluation."}
    alerts = evaluate_smart_alerts(db, house_ids=house_ids)
    db.commit()
    return {"evaluated": len(alerts), "message": "Smart alert evaluation complete."}


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.post("/read-all")
def mark_all_read(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.user_id == current_user.id, Notification.is_read.is_(False)
    ).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read."}
