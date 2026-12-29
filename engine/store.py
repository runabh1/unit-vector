"""Privacy-friendly aggregate analytics and design-partner waitlist SQLite store."""

from __future__ import annotations

import os
import smtplib
import sqlite3
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any

DB_PATH = Path(os.environ.get("UNITVECTOR_DB_PATH", Path(__file__).resolve().parent.parent / "data" / "unitvector.db"))


def _connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS waitlist_leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            company TEXT NOT NULL,
            arr_band TEXT NOT NULL,
            use_case TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS analytics_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_name TEXT NOT NULL,
            page TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def record_event(event_name: str, page: str = "/") -> dict[str, Any]:
    allowed = {
        "page_view",
        "sample_audit_run",
        "tour_completed",
        "csv_uploaded",
        "pdf_exported",
        "waitlist_joined",
    }
    clean_event = event_name if event_name in allowed else "page_view"
    clean_page = (page or "/")[:64]
    with _connect() as conn:
        conn.execute(
            "INSERT INTO analytics_events (event_name, page, created_at) VALUES (?, ?, ?)",
            (clean_event, clean_page, _utc_now()),
        )
        conn.commit()
    return {"recorded": True, "event": clean_event}


def get_stats() -> dict[str, int]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT event_name, COUNT(*) AS cnt FROM analytics_events GROUP BY event_name"
        ).fetchall()
        counts = {r["event_name"]: int(r["cnt"]) for r in rows}
        wl_count = int(conn.execute("SELECT COUNT(*) FROM waitlist_leads").fetchone()[0])

    return {
        "page_views": counts.get("page_view", 0),
        "sample_audits_run": counts.get("sample_audit_run", 0),
        "tours_completed": counts.get("tour_completed", 0),
        "csv_uploads": counts.get("csv_uploaded", 0),
        "pdf_exports": counts.get("pdf_exported", 0),
        "waitlist_signups": wl_count,
    }


def _try_send_smtp_notification(lead: dict[str, str]) -> bool:
    host = os.environ.get("SMTP_HOST", "").strip()
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASS", "").strip()
    notify_to = os.environ.get("NOTIFY_EMAIL", user).strip()
    port = int(os.environ.get("SMTP_PORT", "587"))

    if not (host and user and password and notify_to):
        return False

    msg = EmailMessage()
    msg["Subject"] = f"[UnitVector Design Partner] {lead['company']} ({lead['arr_band']})"
    msg["From"] = user
    msg["To"] = notify_to
    msg.set_content(
        f"New UnitVector Waitlist / Design Partner Request\n\n"
        f"Name: {lead['name']}\n"
        f"Email: {lead['email']}\n"
        f"Company: {lead['company']}\n"
        f"ARR Band: {lead['arr_band']}\n"
        f"Use Case: {lead['use_case']}\n"
    )
    try:
        with smtplib.SMTP(host, port, timeout=6) as server:
            server.starttls()
            server.login(user, password)
            server.send_message(msg)
        return True
    except Exception:
        return False


def save_waitlist_lead(
    name: str,
    email: str,
    company: str,
    arr_band: str,
    use_case: str,
) -> dict[str, Any]:
    clean = {
        "name": name.strip()[:120],
        "email": email.strip()[:160],
        "company": company.strip()[:160],
        "arr_band": arr_band.strip()[:64],
        "use_case": use_case.strip()[:500],
    }
    with _connect() as conn:
        cur = conn.execute(
            """
            INSERT INTO waitlist_leads (name, email, company, arr_band, use_case, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (clean["name"], clean["email"], clean["company"], clean["arr_band"], clean["use_case"], _utc_now()),
        )
        lead_id = int(cur.lastrowid)
        conn.commit()
    record_event("waitlist_joined", "/pitch")
    email_sent = _try_send_smtp_notification(clean)
    return {
        "id": lead_id,
        "stored": True,
        "email_sent": email_sent,
        "note": (
            "Saved and email notification sent."
            if email_sent
            else "Saved to SQLite database (configure SMTP_HOST/SMTP_USER/SMTP_PASS/NOTIFY_EMAIL for instant email alerts)."
        ),
    }
