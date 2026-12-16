"""Read an uploaded CSV / Excel sheet into rows of {phone, name, email, city, course, notes}."""
from __future__ import annotations

import csv
import io
import re

from openpyxl import load_workbook

MAX_ROWS = 20000

# Column headers people actually use, normalised (lowercase, letters/digits only)
HEADER_ALIASES: dict[str, set[str]] = {
    "phone": {"phone", "mobile", "mobileno", "mobilenumber", "phonenumber", "phoneno", "whatsapp",
              "whatsappnumber", "whatsappno", "contact", "contactnumber", "contactno", "number", "cell", "waid"},
    "name": {"name", "fullname", "customername", "leadname", "studentname", "firstname", "contactname"},
    "email": {"email", "emailid", "emailaddress", "mail", "mailid"},
    "city": {"city", "location", "town", "district"},
    "course": {"course", "program", "programme", "interest", "courseinterest", "interestedin", "product",
               "coursename", "programname", "batch"},
    "notes": {"notes", "note", "remarks", "remark", "comment", "comments", "message"},
    # Only used by the student import (ignored for leads)
    "purchase_date": {"purchasedate", "date", "enrolledon", "enrollmentdate", "enrolmentdate", "paymentdate",
                      "orderdate", "joinedon", "joiningdate", "dateofpurchase"},
    "amount": {"amount", "amountpaid", "amountpaidinr", "paid", "fee", "fees", "price", "pricepaid", "payment"},
}


class ImportFileError(ValueError):
    pass


def _norm(header: object) -> str:
    return re.sub(r"[^a-z0-9]", "", str(header or "").lower())


def _cell(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():   # Excel turns 9876543210 into 9876543210.0
        return str(int(value))
    return str(value).strip()


def map_headers(headers: list[object]) -> dict[str, int]:
    mapping: dict[str, int] = {}
    for idx, header in enumerate(headers):
        key = _norm(header)
        for field, aliases in HEADER_ALIASES.items():
            if field not in mapping and key in aliases:
                mapping[field] = idx
    if "phone" not in mapping:
        raise ImportFileError("Could not find a phone/mobile column. Name one column 'phone' or 'mobile'.")
    return mapping


def _rows_from_table(table: list[list[object]]) -> list[dict]:
    # Skip blank lines before the header row
    while table and not any(_cell(c) for c in table[0]):
        table = table[1:]
    if not table:
        raise ImportFileError("The file is empty.")
    mapping = map_headers(table[0])
    out = []
    for raw in table[1:]:
        if not any(_cell(c) for c in raw):
            continue
        row = {f: _cell(raw[i]) if i < len(raw) else "" for f, i in mapping.items()}
        out.append(row)
        if len(out) > MAX_ROWS:
            raise ImportFileError(f"Too many rows - the limit is {MAX_ROWS:,} per file.")
    if not out:
        raise ImportFileError("No data rows found under the header.")
    return out


def parse_upload(filename: str, data: bytes) -> list[dict]:
    name = (filename or "").lower()
    if name.endswith((".xlsx", ".xlsm")):
        try:
            wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        except Exception as exc:
            raise ImportFileError("Could not open the Excel file.") from exc
        ws = wb.worksheets[0]
        return _rows_from_table([list(r) for r in ws.iter_rows(values_only=True)])
    if name.endswith((".csv", ".txt")):
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                text = data.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel
        return _rows_from_table([list(r) for r in csv.reader(io.StringIO(text), dialect)])
    raise ImportFileError("Upload a .csv or .xlsx file.")
