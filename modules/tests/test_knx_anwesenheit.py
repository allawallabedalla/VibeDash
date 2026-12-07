import json
import os
import shutil
import tempfile
import unittest

from vibedash_modules.knx import Module as Knx

from .helpers import at


class TestAnwesenheit(unittest.TestCase):
    def setUp(self):
        self.base = tempfile.mkdtemp(prefix="vd-anwesenheit-")
        self.now = at(2026, 12, 8, 18)
        self.cfg = {
            "einschub_url": "http://haus.invalid/knx",
            "anwesenheit": {"datei": "wunsch.json", "stand": "stand.json", "szene": "Abend"},
        }

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def mod(self):
        return Knx(self.cfg, lambda p: os.path.join(self.base, p), lambda u, t=60: {}, lambda: self.now)

    def sec(self):
        for s in self.mod().board()["sections"]:
            if s.get("id") == "anwesenheit:simulation":
                return s
        self.fail("section missing")

    def stand(self, **kw):
        d = {"aktualisiert": "2026-12-08T17:59:00+01:00", "ok": True, **kw}
        with open(os.path.join(self.base, "stand.json"), "w", encoding="utf-8") as f:
            json.dump(d, f)

    def act(self, value):
        return self.mod().action({"item": "anwesenheit:simulation", "action": "choose", "value": value})

    def test_off_by_default(self):
        self.assertEqual(self.sec()["selected"], "aus")

    def test_on_waits_then_shows_next(self):
        code, body = self.act("an")
        self.assertEqual(code, 200)
        with open(os.path.join(self.base, "wunsch.json"), encoding="utf-8") as f:
            self.assertIs(json.load(f)["aktiv"], True)
        s = self.sec()
        self.assertEqual(s["selected"], "an")
        self.assertIn("Haus meldet sich nicht", s["note"])
        self.stand(aktiv=False)
        self.assertIn("Wartet auf das Haus", self.sec()["note"])
        self.stand(aktiv=True, naechste="18:20 Flur")
        self.assertIn("Nächstes: 18:20 Flur", self.sec()["note"])

    def test_pause_today_only(self):
        self.act("an")
        self.stand(aktiv=True, pause_tag="2026-12-08", pause_um="17:30")
        self.assertIn("Heute Pause (Szene „Abend“ um 17:30)", self.sec()["note"])
        self.stand(aktiv=True, pause_tag="2026-12-07")
        self.assertNotIn("Pause", self.sec()["note"])

    def test_off_again_and_bad_value(self):
        self.act("an")
        self.act("aus")
        self.assertEqual(self.sec()["selected"], "aus")
        code, _ = self.act("x")
        self.assertEqual(code, 400)

    def test_without_config_and_next_to_wecker(self):
        self.cfg["wecker"] = {"datei": "pause.json"}
        ids = [s.get("id") for s in self.mod().board()["sections"]][:2]
        self.assertEqual(ids, ["wecker:pause", "anwesenheit:simulation"])
        code, _ = self.mod().action({"item": "wecker:pause", "action": "choose", "value": "aus"})
        self.assertEqual(code, 200)
        del self.cfg["anwesenheit"]
        code, _ = self.act("an")
        self.assertEqual(code, 404)
        self.assertNotIn("anwesenheit:simulation", [s.get("id") for s in self.mod().board()["sections"]])


if __name__ == "__main__":
    unittest.main()
