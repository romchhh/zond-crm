#!/usr/bin/env python3
"""Імпорт пропущеного дзвінка Ringostat у CRM.

Приклад:
  ZOND_KEY_PHONE='zond_…' python3 scripts/import-ringostat-call.py
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from getpass import getpass

URL = os.getenv("CRM_URL", "https://crm.zond.agency/api/ringostat")
KEY = (os.getenv("ZOND_KEY_PHONE") or "").strip() or getpass("Ключ каналу «Телефон»: ").strip()

# Дзвінок з журналу Ringostat: сьогодні 13:26:53
CALL = {
    "call_id": "rs-20261208-132653-380974923950",
    "caller": "380974923950",
    "type": "in",
    "status": "ANSWERED",
    "date": "2026-12-08 13:26:53",
    "waiting": 13,
    "billsec": 41,
    "destination": "380503264504",
    "employee": "380997424154",
    "scheme": "Резервна схема переадресації",
    "record_link": "",
}


def post(payload: dict) -> tuple[int, str]:
    request = urllib.request.Request(
        URL,
        data=json.dumps(payload, ensure_ascii=False).encode(),
        headers={
            "Authorization": f"Bearer {KEY}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode(errors="replace")
    except OSError as error:
        return 0, str(error)


def main() -> int:
    check = urllib.request.Request(
        URL + "?check=1",
        data=b"{}",
        headers={
            "Authorization": f"Bearer {KEY}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(check, timeout=20) as response:
            print("check:", response.status, response.read().decode())
    except urllib.error.HTTPError as error:
        print("check FAIL:", error.code, error.read().decode(errors="replace"))
        return 1

    code, body = post(CALL)
    print("import:", code, body)
    print("payload:", json.dumps(CALL, ensure_ascii=False))
    if code not in (200, 201):
        return 1
    print("OK — лід у CRM (джерело Телефон, номер +380974923950).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
