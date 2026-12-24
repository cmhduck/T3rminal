"""Turns stored rows into the numbers the page shows."""
import time
from collections import defaultdict
from datetime import date, timedelta

from .sync import today

DEFAULT_RATE = 0.0038      # USD per Earned Robux, Roblox's standard DevEx rate
CASHOUT_MIN = 30000        # Earned Robux needed for one DevEx request

NAMES = {"dau": "DailyActiveUsers", "sessions": "Visits", "payers": "PayingUsers",
         "playtime": "AveragePlayTimeMinutesPerDAU", "retention": "ForwardD1Retention"}
SUMMED = {"sessions"}      # the rest are averaged over the days that have data


def _days(start, end):
    return [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]


def _rate(db):
    return float(db.get("rate", DEFAULT_RATE))


def _metric(db, metric, uid=None):
    """{universe_id: {day: value}}"""
    sql, args = "SELECT universe_id, day, value FROM metrics WHERE metric=?", [metric]
    if uid:
        sql, args = sql + " AND universe_id=?", args + [uid]
    out = defaultdict(dict)
    for r in db.rows(sql, args):
        out[r["universe_id"]][r["day"]] = r["value"]
    if metric == "ForwardD1Retention":
        # Roblox's docs don't say whether this is 0-1 or 0-100. Real games are never
        # at or below 1% every single day, so values that small must be fractions.
        for days in out.values():
            if days and max(days.values()) <= 1:
                for d in days:
                    days[d] *= 100
    return out


def _add(target, days):
    for d, v in days.items():
        target[d] = target.get(d, 0) + v


def _window(db, days, uid=None):
    end = today()
    if days:
        return end - timedelta(days=days - 1), end
    args = (uid, uid)
    first = [r["d"] for r in db.rows(
        "SELECT MIN(day) d FROM metrics WHERE ? IS NULL OR universe_id=? UNION ALL "
        "SELECT MIN(day) FROM ledger WHERE kind='earning' AND (? IS NULL OR universe_id=?)",
        args + args) if r["d"]]
    start = date.fromisoformat(min(first)) if first else end - timedelta(days=29)
    return min(start, end - timedelta(days=6)), end


def _change(series, start, how):
    """Percent change against the equally long stretch just before `start`."""
    if not series:
        return None
    last = date.fromisoformat(max(series))
    n = (last - start).days + 1
    before = start - timedelta(days=n)
    if n < 1 or date.fromisoformat(min(series)) > before:
        return None            # not enough history for a fair comparison
    now = [series[d] for d in _days(start, last) if d in series]
    then = [series[d] for d in _days(before, start - timedelta(days=1)) if d in series]
    if not now or not then or not sum(then):
        return None
    if how == "sum":
        return (sum(now) / sum(then) - 1) * 100
    return (sum(now) / len(now)) / (sum(then) / len(then)) * 100 - 100


def _stat(series, start, end, how="sum"):
    vals = [series[d] for d in _days(start, end) if d in series]
    if not vals:
        return {"value": None, "change": None}
    v = sum(vals) if how == "sum" else sum(vals) / len(vals)
    return {"value": v, "change": _change(series, start, how)}


def _before(series, start, end):
    """The equally long stretch before `start`, or None if there's nothing in it."""
    n = (end - start).days + 1
    pts = _points(series, start - timedelta(days=n), start - timedelta(days=1))
    return pts if any(v is not None for _, v in pts) else None


def _points(series, start, end):
    return [[d, series.get(d)] for d in _days(start, end)]


def _manual(db):
    """Hand-entered earnings: {universe_id or None: {day: robux}}"""
    out = defaultdict(dict)
    for r in db.rows("SELECT universe_id, day, SUM(robux) v FROM ledger "
                     "WHERE kind='earning' GROUP BY universe_id, day"):
        out[r["universe_id"]][r["day"]] = r["v"]
    return out


def money(db, earned):
    """Balance and lifetime totals. `earned` is {day: robux} across everything."""
    ledger = db.rows("SELECT * FROM ledger ORDER BY day DESC, id DESC")
    paid = sum(e["usd"] for e in ledger if e["kind"] == "cashout")
    costs = sum(e["usd"] for e in ledger if e["kind"] == "cost")
    base, base_day, base_at = db.get("balance"), db.get("balance_day"), 0
    if base is not None:
        base_at = float(db.get("balance_at", 0))
        manual = defaultdict(int)
        for e in ledger:
            if e["kind"] == "earning":
                manual[e["day"]] += e["robux"]
        # Synced days count once they are past the day the balance was entered.
        # Hand-entered rows on that same day count if they were added afterwards.
        def after(e):
            return e["day"] > base_day or (e["day"] == base_day and e["created_at"] > base_at)
        balance = int(base) + sum(v - manual[d] for d, v in earned.items() if d > base_day)
        for e in ledger:
            if after(e):
                balance += e["robux"] if e["kind"] == "earning" else -e["robux"]
    else:
        balance = sum(earned.values()) - sum(e["robux"] for e in ledger if e["kind"] != "earning")
    recent = {d: v for d, v in earned.items() if d >= (today() - timedelta(days=30)).isoformat()}
    span = len(_days(*(date.fromisoformat(f(recent)) for f in (min, max)))) if recent else 0
    return {"pace": sum(recent.values()) / span if span >= 7 else 0,    # a week, or it's a guess
            "balance": max(0, round(balance)), "balance_day": base_day if base is not None else None,
            "minimum": CASHOUT_MIN, "earned_since": min(earned) if earned else None,
            "paid_usd": paid, "costs_usd": costs, "ledger": ledger}


def _latest(db):
    return {r["universe_id"]: r for r in db.rows(
        "SELECT s.* FROM snapshots s JOIN (SELECT universe_id u, MAX(ts) t FROM snapshots "
        "GROUP BY universe_id) m ON s.universe_id=m.u AND s.ts=m.t")}


def _live(snap):
    s = snap or {}
    votes = (s.get("up") or 0) + (s.get("down") or 0)
    return {"playing": s.get("playing"), "visits": s.get("visits"),
            "favorites": s.get("favorites"), "likes": s["up"] / votes * 100 if votes else None}


def overview(db, days):
    start, end = _window(db, days)
    games = db.rows("SELECT * FROM games")
    revenue, dau = _metric(db, "DailyRevenue"), _metric(db, NAMES["dau"])
    latest, manual = _latest(db), _manual(db)
    earned, players, out = {}, {}, []
    for days_ in manual.values():
        _add(earned, days_)
    for g in games:
        uid = g["universe_id"]
        _add(earned, revenue.get(uid, {}))
        _add(players, dau.get(uid, {}))
        mine = dict(revenue.get(uid, {}))
        _add(mine, manual.get(uid, {}))
        out.append(dict(
            id=uid, name=g["name"], creator=g["creator"], icon=g["icon"],
            robux=_stat(mine, start, end), dau=_stat(dau.get(uid, {}), start, end, "avg"),
            spark=[v for _, v in _points(mine, start, end)], **_live(latest.get(uid))))
    out.sort(key=lambda g: (-(g["robux"]["value"] or 0), -(g["visits"] or 0)))
    playing = [g["playing"] for g in out if g["playing"] is not None]
    visits = [g["visits"] for g in out if g["visits"] is not None]
    return {
        "start": start.isoformat(), "end": end.isoformat(), "rate": _rate(db),
        "robux": _stat(earned, start, end), "dau": _stat(players, start, end, "avg"),
        "playing": sum(playing) if playing else None, "visits": sum(visits) if visits else None,
        "revenue_days": _points(earned, start, end), "revenue_before": _before(earned, start, end),
        "games": out, "money": money(db, earned),
    }


def game(db, uid, days):
    g = db.rows("SELECT * FROM games WHERE universe_id=?", (uid,))
    if not g:
        return None
    g = g[0]
    start, end = _window(db, days, uid)
    mine = dict(_metric(db, "DailyRevenue", uid).get(uid, {}))
    _add(mine, _manual(db).get(uid, {}))
    stats, series = {"robux": _stat(mine, start, end)}, {"robux": _points(mine, start, end)}
    for key, metric in NAMES.items():
        s = _metric(db, metric, uid).get(uid, {})
        stats[key] = _stat(s, start, end, "sum" if key in SUMMED else "avg")
        series[key] = _points(s, start, end)
    since = time.time() - ((end - start).days + 1) * 86400
    snaps = db.rows("SELECT ts, playing FROM snapshots WHERE universe_id=? AND ts>=? ORDER BY ts",
                    (uid, since))
    step = max(1, len(snaps) // 300)
    sources = db.rows("SELECT source name, SUM(value) value FROM sources WHERE universe_id=? AND "
                      "day BETWEEN ? AND ? GROUP BY source HAVING SUM(value) > 0 ORDER BY 2 DESC",
                      (uid, start.isoformat(), end.isoformat()))
    errors = db.rows("SELECT DISTINCT error FROM sync_state WHERE universe_id=? AND "
                     "error IS NOT NULL", (uid,))
    return {
        "id": uid, "name": g["name"], "creator": g["creator"], "icon": g["icon"],
        "place_id": g["place_id"], "created": g["created"], "rate": _rate(db),
        "start": start.isoformat(), "end": end.isoformat(),
        "stats": stats, "series": series, "robux_before": _before(mine, start, end),
        "sources": sources,
        "live": [[s["ts"], s["playing"]] for s in snaps[::step]],
        "errors": [e["error"] for e in errors], **_live(_latest(db).get(uid)),
    }
