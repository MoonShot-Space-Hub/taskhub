import io

import pytest
from openpyxl import Workbook

from app.importer import ImportFileError, parse_upload


def test_csv_with_common_headers():
    data = "﻿Full Name,Mobile Number,Email ID,City,Course\nAsha,98765 43210,a@x.com,Pune,TIM\n,,,,\n".encode()
    rows = parse_upload("leads.csv", data)
    assert rows == [{"name": "Asha", "phone": "98765 43210", "email": "a@x.com", "city": "Pune", "course": "TIM"}]


def test_semicolon_csv():
    rows = parse_upload("x.csv", b"phone;name\n9876543210;Ravi\n")
    assert rows[0] == {"phone": "9876543210", "name": "Ravi"}


def test_xlsx_numeric_phone():
    wb = Workbook()
    ws = wb.active
    ws.append(["WhatsApp Number", "Name", "Interested In"])
    ws.append([919876543210.0, "Meera", "AI Elite"])
    buf = io.BytesIO()
    wb.save(buf)
    rows = parse_upload("sheet.xlsx", buf.getvalue())
    assert rows == [{"phone": "919876543210", "name": "Meera", "course": "AI Elite"}]


def test_missing_phone_column():
    with pytest.raises(ImportFileError, match="phone"):
        parse_upload("x.csv", b"name,city\nA,B\n")


def test_unsupported_type():
    with pytest.raises(ImportFileError):
        parse_upload("x.pdf", b"%PDF")
