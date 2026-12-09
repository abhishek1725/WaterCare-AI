"""In-app notification service and extensible email delivery interface."""

import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.models.entities import Notification

logger = logging.getLogger("watercare.notifications")


class EmailNotificationAdapter:
    """Placeholder interface for future SMTP / Resend email alerts."""

    def send_email(self, recipient_email: str, subject: str, body: str) -> str:
        logger.debug("Email adapter stub invoked for %s (%s)", recipient_email, subject)
        return "NOT_CONFIGURED"


email_adapter = EmailNotificationAdapter()


def create_notification(
    db: Session,
    *,
    user_id: uuid.UUID,
    notification_type: str,
    title: str,
    message: str,
    severity: str = "info",
    house_id: Optional[uuid.UUID] = None,
    test_id: Optional[uuid.UUID] = None,
    report_id: Optional[uuid.UUID] = None,
    iot_device_id: Optional[uuid.UUID] = None,
) -> Notification:
    notification = Notification(
        user_id=user_id,
        house_id=house_id,
        test_id=test_id,
        report_id=report_id,
        iot_device_id=iot_device_id,
        notification_type=notification_type,
        severity=severity,
        title=title,
        message=message,
        email_status="NOT_CONFIGURED",
    )
    db.add(notification)
    return notification
