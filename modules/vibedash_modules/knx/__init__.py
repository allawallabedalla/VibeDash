"""Module "knx": light and operation, defects, reports per kind, light per day, daily rhythm, night activity,
light ideas and light per room – the KNX results of the house program, shown as a tab. Only reads; with "wecker" a
choice „Licht-Wecker“ on top stores a wish for the house (wecker.py), with "anwesenheit" a choice „Anwesenheit“
(anwesenheit.py); it switches nothing itself.

Config (local/modules/knx.json, template modules/templates/knx.json):
  einschub_url   house service with the KNX results (format in board.py)
  zeitzone       default "Europe/Berlin"
  wecker         optional {datei, ab?, bis?, stand?} – skip the house's light wake-up for one morning (wecker.py)
  anwesenheit    optional {datei, stand?} – presence simulation of the lights on/off (anwesenheit.py)
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

from . import anwesenheit, board, wecker


def fetch_json(url: str, timeout: int = 60):
    with urllib.request.urlopen(url, timeout=timeout) as r:  # noqa: S310 – address from the local config only
        return json.load(r)


class Module:
    name = "knx"
    feeds: dict = {}

    def __init__(self, cfg: dict, path, fetch=fetch_json, clock=time.time):
        if not cfg.get("einschub_url"):
            raise ValueError("einschub_url missing")
        self.cfg, self.path, self.fetch, self.clock = cfg, path, fetch, clock
        self.tz = ZoneInfo(cfg.get("zeitzone") or "Europe/Berlin")

    def board(self) -> dict:
        now_ms = int(self.clock() * 1000)
        u = self.cfg["einschub_url"]
        try:
            data = self.fetch(u + ("&" if "?" in u else "?") + urllib.parse.urlencode({"bis": now_ms})) or {}
        except Exception:  # noqa: BLE001 – an empty board instead of an error page
            data = {}
        out = board.build(data if isinstance(data, dict) else {}, now_ms, self.tz)
        w = self.cfg.get("wecker") or {}
        if w.get("datei"):
            out["sections"].insert(0, wecker.section(w, self.path, self.tz, now_ms / 1000))
        a = self.cfg.get("anwesenheit") or {}
        if a.get("datei"):
            sec = anwesenheit.section(a, self.path, self.tz, now_ms / 1000)
            out["sections"].insert(1 if w.get("datei") else 0, sec)
        return out

    def action(self, d: dict):
        """{item: "wecker:pause", action: "choose", value: "aus" | "normal"} or
        {item: "anwesenheit:simulation", action: "choose", value: "an" | "aus"} -> stores the wish for the house."""
        a = self.cfg.get("anwesenheit") or {}
        if a.get("datei") and d.get("item") == anwesenheit.ITEM and d.get("action") == "choose":
            return anwesenheit.choose(a, self.path, d.get("value"), self.tz, self.clock())
        w = self.cfg.get("wecker") or {}
        if not w.get("datei") or d.get("item") != wecker.ITEM or d.get("action") != "choose":
            return 404, {"ok": False, "text": "keine Aktion"}
        return wecker.choose(w, self.path, d.get("value"), self.tz, self.clock())
