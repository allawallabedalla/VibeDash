"""„Anwesenheit simulieren“ on the KNX tab (Nutzer 07.12.2026: Licht-Anwesenheitssimulation für den Urlaub).

A choice with two options. The wish goes into a small file (config "anwesenheit": {"datei"}); the HOUSE reads it
every minute and switches the lights after the learned pattern. Nothing is switched here.
The house pauses on its own for the rest of the day when someone presses a scene (config "szene", its name only),
and runs again from midnight. With "stand" (a file the house writes each minute:
{"aktiv": bool, "pause_tag": "YYYY-MM-DD"|null, "pause_um": "HH:MM", "naechste": "HH:MM Raum"|null,
"aktualisiert": iso, "ok": bool}) the note says what the house is doing.
"""

from __future__ import annotations

import json
import os
import threading
from datetime import datetime

ITEM = "anwesenheit:simulation"
STILL_S = 5 * 60  # stand older than this: the house is silent


def _load(path: str | None) -> dict:
    if not path:
        return {}
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def wanted(path: str) -> bool:
    return _load(path).get("aktiv") is True


def store(path: str, on: bool, tz, now: float) -> dict:
    data = {"aktiv": on, "gesetzt": datetime.fromtimestamp(now, tz).isoformat(timespec="minutes")}
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = f"{path}.tmp{os.getpid()}.{threading.get_ident()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.chmod(tmp, 0o644)  # the house reads it
    os.replace(tmp, path)
    return data


def _note(on: bool, stand: dict, have_stand: bool, tz, now: float, szene: str) -> str:
    if not on:
        head = "Aus. Licht wie gewohnt."
    else:
        head = "An. Licht nach Gewohnheit, nur im Dunkeln."
    if not have_stand:
        return head
    try:
        age = now - datetime.fromisoformat(str(stand.get("aktualisiert"))).timestamp()
    except ValueError:
        age = None
    if age is None or age > STILL_S:
        return head + " Haus meldet sich nicht." if on else head
    if stand.get("ok") is False:
        return head + " Haus meldet Fehler beim Schalten."
    if bool(stand.get("aktiv")) != on:
        return head + " Wartet auf das Haus (≤ 1 min)."
    if not on:
        return head
    today = datetime.fromtimestamp(now, tz).date().isoformat()
    if stand.get("pause_tag") == today:
        um = f" um {stand['pause_um']}" if stand.get("pause_um") else ""
        return f"Heute Pause ({szene}{um}). Ab 0 Uhr wieder an."
    if stand.get("naechste"):
        return head + f" Nächstes: {stand['naechste']}."
    return head + " Heute nichts mehr geplant."


def section(cfg: dict, path, tz, now: float) -> dict:
    on = wanted(path(cfg["datei"]))
    have_stand = bool(cfg.get("stand"))
    stand = _load(path(cfg["stand"])) if have_stand else {}
    szene = f"Szene „{cfg['szene']}“" if cfg.get("szene") else "Anwesenheits-Szene"
    return {
        "type": "choice",
        "title": "Anwesenheit",
        "id": ITEM,
        "selected": "an" if on else "aus",
        "options": [
            {"value": "aus", "label": "Aus", "sub": "Licht normal"},
            {"value": "an", "label": "An", "sub": "Licht simuliert"},
        ],
        "slot": "top",
        "note": _note(on, stand, have_stand, tz, now, szene),
        "info": {
            "what": "Für den Urlaub: Das Haus schaltet Lampen nach dem gelernten Tagesmuster mit Zufall, dazu kurze "
            "Wege wie von Präsenzmeldern. Nur wenn es draußen dunkel ist. "
            f"{szene} gedrückt = jemand ist da: Pause bis Mitternacht, dann läuft es von selbst weiter. "
            "Es macht nur Lampen aus, die es selbst angemacht hat.",
            "source": "Licht-Mitschnitt des Hauses; VibeDash legt nur den Wunsch in einer Datei ab.",
        },
    }


def choose(cfg: dict, path, value: str, tz, now: float) -> tuple[int, dict]:
    if value not in ("an", "aus"):
        return 400, {"ok": False, "text": "unbekannte Wahl"}
    store(path(cfg["datei"]), value == "an", tz, now)
    return 200, {"ok": True, "text": "Anwesenheit: " + ("an" if value == "an" else "aus")}
