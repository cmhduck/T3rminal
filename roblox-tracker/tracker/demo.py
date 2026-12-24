"""Made-up games so the app can be explored before connecting anything."""
import math
import random
import time
from datetime import timedelta

from .sync import today

GAMES = [("Sample: Lava Tower Rush", 900, 5200, 2.1), ("Sample: Pet Bakery", 420, 2100, 1.4),
         ("Sample: Night Shift Subway", 200, 640, 0.9)]
SOURCES = [("Developer products", .58), ("Passes", .31), ("Private servers", .11)]


def fill(db):
    rnd, end, now = random.Random(7), today(), int(time.time())
    for i, (name, age, dau0, per_user) in enumerate(GAMES, 1):
        db.add_game({"universe_id": i, "place_id": None, "name": name, "creator": "Sample data",
                     "created": (end - timedelta(days=age)).isoformat()}, now)
        metrics, sources = [], []
        for n in range(min(age, 700), 0, -1):
            day = end - timedelta(days=n)
            weekend = 1.35 if day.weekday() >= 5 else 1
            growth = 1.35 - n / 900 + .25 * math.sin(n / 38 + i)
            dau = max(20, dau0 * growth * weekend * rnd.uniform(.88, 1.12))
            rev = dau * per_user * .11 * rnd.uniform(.75, 1.3)
            for m, v in (("DailyActiveUsers", round(dau)), ("DailyRevenue", round(rev)),
                         ("Visits", round(dau * 1.6)), ("PayingUsers", round(dau * .012)),
                         ("AveragePlayTimeMinutesPerDAU", 11 + 3 * i + rnd.uniform(-1.5, 1.5)),
                         ("ForwardD1Retention", 5 + i + rnd.uniform(-1, 1))):
                metrics.append((i, m, day.isoformat(), v))
            for s, share in SOURCES:
                sources.append((i, day.isoformat(), s, rev * share))
        snaps = []
        for h in range(24 * 14, -1, -1):
            ts = now - h * 3600
            wave = 1 + .5 * math.sin((ts % 86400) / 86400 * 2 * math.pi - 2)
            snaps.append((i, ts, round(dau0 * .03 * wave * rnd.uniform(.85, 1.15)),
                          dau0 * age - h * 40, dau0 * 9 - h // 4, dau0 * 3, round(dau0 * .3 * i)))
        with db.write() as c:
            c.executemany("INSERT INTO metrics VALUES (?,?,?,?)", metrics)
            c.executemany("INSERT INTO sources VALUES (?,?,?,?)", sources)
            c.executemany("INSERT INTO snapshots VALUES (?,?,?,?,?,?,?)", snaps)
    d = lambda n: (end - timedelta(days=n)).isoformat()
    with db.write() as c:
        c.executemany("INSERT INTO ledger (day, kind, robux, usd, note, universe_id, created_at) "
                      "VALUES (?,?,?,?,?,?,?)", [
                          (d(41), "cashout", 420000, 1596.00, "DevEx request", None, now),
                          (d(150), "cashout", 390000, 1482.00, "DevEx request", None, now),
                          (d(24), "cost", 0, 85.00, "Thumbnail artist", 1, now),
                          (d(63), "cost", 6000, 0, "Sponsored ads", 2, now)])
    db.set("last_snapshot", now)
    db.set("last_analytics", now)
    db.set("balance", 21400)
    db.set("balance_day", d(1))
    db.set("balance_at", now)
