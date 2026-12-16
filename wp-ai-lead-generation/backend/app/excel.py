"""Build the Excel (.xlsx) lead sheets: one 'Leads' sheet plus a 'By day' summary."""
from __future__ import annotations

import io
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Iterable

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font, PatternFill

IST = timezone(timedelta(hours=5, minutes=30), "IST")   # India has no daylight saving

# (header, key, column width)
COLUMNS = [
    ("Date added", "added_day", 12), ("Time added", "added_time", 10), ("Name", "name", 24),
    ("Phone", "phone", 16), ("Email", "email", 26), ("City", "city", 14),
    ("New or existing", "is_student", 16), ("Courses bought", "student_courses", 28),
    ("Temperature", "temperature", 12), ("Score", "score", 8), ("Writing about", "intent", 14),
    ("Course interest", "course_interest", 22), ("Program", "program_code", 10),
    ("Status", "status", 12), ("Source", "source", 10), ("Messages", "message_count", 10),
    ("Last message", "last_message_at", 17), ("Why this rating", "score_reasons", 50),
    ("Assigned to", "assigned_to", 18), ("Notes", "notes", 30),
]
HEADER_FONT = Font(bold=True, color="FFFFFF")
HEADER_FILL = PatternFill("solid", fgColor="1F3A5F")


def _ist(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(IST).replace(tzinfo=None)   # Excel has no time zones


def _safe_text(text: str) -> str:
    # Stop spreadsheet formula injection from chat text / imported names
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def cell_value(key: str, row: dict):
    if key in ("added_day", "added_time"):
        added = _ist(row.get("created_at"))
        if added is None:
            return None
        return added.date() if key == "added_day" else added.strftime("%H:%M")
    value = row.get(key)
    if value is None:
        return None
    if key == "is_student":
        return lead_kind(row)
    if key == "score_reasons":
        value = "; ".join(f"{r.get('label')} ({r.get('points'):+d})" for r in (value or [])
                          if isinstance(r, dict) and r.get("points"))
    elif isinstance(value, list):
        value = ", ".join(map(str, value))
    elif isinstance(value, datetime):
        return _ist(value)
    elif isinstance(value, (int, float, date)):
        return value
    return _safe_text(str(value))


CUSTOMER_INTENTS = ("support", "refund", "complaint")


def lead_kind(row: dict) -> str:
    if row.get("is_student"):
        return "Existing student"
    if row.get("intent") in CUSTOMER_INTENTS:
        return "Customer (paid / support)"
    return "New lead"


def _header(ws, titles: list[str]) -> list[WriteOnlyCell]:
    cells = []
    for t in titles:
        c = WriteOnlyCell(ws, value=t)
        c.font, c.fill = HEADER_FONT, HEADER_FILL
        cells.append(c)
    return cells


def build_workbook(rows: Iterable[dict]) -> bytes:
    wb = Workbook(write_only=True)
    ws = wb.create_sheet("Leads")
    ws.freeze_panes = "A2"
    for i, (_, _, width) in enumerate(COLUMNS):
        ws.column_dimensions[chr(ord("A") + i)].width = width
    ws.append(_header(ws, [h for h, _, _ in COLUMNS]))

    per_day: dict[date, Counter] = {}
    for row in rows:
        values = []
        for _, key, _ in COLUMNS:
            v = cell_value(key, row)
            if isinstance(v, (date, datetime)):
                c = WriteOnlyCell(ws, value=v)
                c.number_format = "dd-mmm-yyyy" if key == "added_day" else "dd-mmm-yyyy hh:mm"
                v = c
            values.append(v)
        ws.append(values)
        day = cell_value("added_day", row)
        if day:
            tally = per_day.setdefault(day, Counter())
            tally["total"] += 1
            tally[{"Existing student": "students", "Customer (paid / support)": "customers"}.get(lead_kind(row), "new")] += 1
            if row.get("temperature") in ("hot", "warm", "cold"):
                tally[row["temperature"]] += 1

    summary = wb.create_sheet("By day")
    summary.freeze_panes = "A2"
    for col, width in zip("ABCDEFGH", (14, 10, 12, 22, 18, 8, 8, 8)):
        summary.column_dimensions[col].width = width
    summary.append(_header(summary, ["Date added", "Total", "New leads", "Customers (paid / support)", "Existing students", "Hot", "Warm", "Cold"]))
    for day in sorted(per_day):
        t = per_day[day]
        c = WriteOnlyCell(summary, value=day)
        c.number_format = "dd-mmm-yyyy"
        summary.append([c, t["total"], t["new"], t["customers"], t["students"], t["hot"], t["warm"], t["cold"]])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
