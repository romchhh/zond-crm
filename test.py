#!/usr/bin/env python3
"""Тест прийому дзвінків Ringostat у ZOND CRM (лише стандартна бібліотека).

Запуск: python3 test_ringostat.py
Увага: створює в CRM два тестові ліди (+380000000001 і +380000000002).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from getpass import getpass

URL = os.getenv("CRM_URL", "https://crm.zond.agency/api/ringostat")
KEY = os.getenv("ZOND_KEY_PHONE") or getpass("Ключ каналу «Телефон»: ").strip()


def post(payload: dict, key: str, query: str = "") -> tuple[int, str]:
    request = urllib.request.Request(
        URL + query,
        data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode(errors="replace")
    except OSError as error:  # немає зʼєднання, таймаут, помилка SSL
        return 0, str(error)


def main() -> int:
    run = f"test-{int(time.time())}"
    answered = {
        "call_id": f"{run}-1", "caller": "380000000001", "type": "in",
        "status": "ANSWERED", "billsec": "42", "waiting": "5",
        "source": "google", "medium": "cpc", "landing": "https://zond.agency/",
    }
    missed = {
        "call_id": f"{run}-2", "caller": "380000000002", "type": "in",
        "status": "NO ANSWER", "billsec": "0", "waiting": "25",
    }
    outbound = {"call_id": f"{run}-3", "caller": "380000000003", "type": "out"}
    no_call_id = {"caller": "380000000001", "type": "in"}

    tests = [
        # назва, очікуваний код, дані, ключ, query
        ("ключ і канал", 200, {}, KEY, "?check=1"),
        ("чужий ключ відхилено", 401, {}, "wrong-key", "?check=1"),
        ("відповіданий дзвінок", 201, answered, KEY, ""),
        ("повтор без дубля", 200, answered, KEY, ""),
        ("пропущений дзвінок", 201, missed, KEY, ""),
        ("вихідний ігнорується", 200, outbound, KEY, ""),
        ("без call_id помилка", 400, no_call_id, KEY, ""),
    ]

    failed = 0
    for name, expected, payload, key, query in tests:
        code, body = post(payload, key, query)
        ok = code == expected
        failed += not ok
        note = "" if ok else f" — очікували {expected}"
        print(f"{'OK  ' if ok else 'FAIL'} {name} ({code}){note} {body}")
        if name == "ключ і канал" and not ok:
            print("\nДалі не перевіряю: виправте ключ або доступ до сервера.")
            return 1

    print(f"\nПомилок: {failed}" if failed else "\nУсі перевірки пройдено.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())