"""Roblox web API client: public game stats, plus the Open Cloud analytics API."""
import json
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

ANALYTICS = "https://apis.roblox.com/analytics-query-api/"


class RobloxError(Exception):
    """Carries a message that is fit to show the user."""

    def __init__(self, message, status=None, code=None):
        super().__init__(message)
        self.status = status
        self.code = code


def _message(body, status):
    try:
        d = json.loads(body)
        if isinstance(d.get("error"), dict):
            return d["error"].get("message") or "", d["error"].get("code")
        if d.get("errors"):
            return d["errors"][0].get("message") or "", None
        return d.get("message") or "", None
    except (ValueError, AttributeError, IndexError, TypeError):
        return "", None


def request(url, body=None, headers=None, tries=4):
    """JSON request that waits out rate limits and retries brief outages."""
    data = json.dumps(body).encode() if body is not None else None
    h = {"Accept": "application/json", "User-Agent": "stud-ledger/1.0"}
    if data is not None:
        h["Content-Type"] = "application/json"
    h.update(headers or {})
    for attempt in range(tries):
        last = attempt == tries - 1
        try:
            req = urllib.request.Request(url, data=data, headers=h)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            msg, code = _message(e.read(), e.code)
            # Code 3000 means the query itself is too big, so waiting won't help.
            if e.code == 429 and code != 3000 and not last:
                wait = e.headers.get("retry-after") or e.headers.get("x-ratelimit-reset") or ""
                time.sleep(min(int(wait) + 1, 65) if wait.isdigit() else 15 * (attempt + 1))
                continue
            if e.code >= 500 and not last:
                time.sleep(2 ** attempt)
                continue
            raise RobloxError(msg or "Roblox returned an error (%d)." % e.code, e.code, code)
        except (urllib.error.URLError, OSError, ValueError) as e:
            if isinstance(getattr(e, "reason", None), ssl.SSLCertVerificationError):
                raise RobloxError(
                    "Python can't verify Roblox's certificate. On a Mac, open "
                    "Applications, then your Python folder, and run "
                    "Install Certificates.command.")
            if last:
                raise RobloxError("Couldn't reach Roblox. Check your internet connection.")
            time.sleep(2 ** attempt)


# ---------- public data, no key needed ----------

def _chunks(ids, n=50):
    ids = list(ids)
    for i in range(0, len(ids), n):
        yield ",".join(str(x) for x in ids[i:i + n])


def game_stats(ids):
    """Live numbers for each universe ID: {id: {...}}."""
    out = {}
    for part in _chunks(ids):
        for g in request("https://games.roblox.com/v1/games?universeIds=" + part)["data"]:
            out[g["id"]] = {
                "universe_id": g["id"], "place_id": g["rootPlaceId"], "name": g["name"],
                "creator": g["creator"]["name"], "created": g["created"][:10],
                "playing": g["playing"] or 0, "visits": g["visits"] or 0,
                "favorites": g.get("favoritedCount") or 0, "up": 0, "down": 0, "icon": None}
        for v in request("https://games.roblox.com/v1/games/votes?universeIds=" + part)["data"]:
            if v["id"] in out:
                out[v["id"]].update(up=v["upVotes"], down=v["downVotes"])
        icons = request("https://thumbnails.roblox.com/v1/games/icons?universeIds=" + part +
                        "&size=150x150&format=Png&isCircular=false")["data"]
        for t in icons:
            if t["targetId"] in out:
                out[t["targetId"]]["icon"] = t.get("imageUrl")
    return out


def _list_games(url):
    ids, cursor = [], ""
    for _ in range(4):
        d = request(url + "?accessFilter=Public&limit=50&sortOrder=Desc&cursor=" +
                    urllib.parse.quote(cursor))
        ids += [g["id"] for g in d["data"]]
        cursor = d.get("nextPageCursor")
        if not cursor:
            break
    return ids


def _group_games(gid):
    return _list_games("https://games.roblox.com/v2/groups/%s/gamesV2" % gid)


def _user_games(uid):
    """A user's own games and those of every group they own."""
    ids = _list_games("https://games.roblox.com/v2/users/%s/games" % uid)
    groups = request("https://groups.roblox.com/v2/users/%s/groups/roles" % uid)["data"]
    for g in groups:
        if g["role"]["rank"] == 255:
            ids += _group_games(g["group"]["id"])
    return ids


def lookup(text):
    """Turn a link, ID or username into a list of games."""
    text = text.strip()
    if not text:
        raise RobloxError("Enter a game link, a group link, or your Roblox username.")
    m = re.search(r"/(games|users|groups|communities|experiences)/(\d+)", text)
    if m:
        kind, num = m.groups()
        if kind == "users":
            ids = _user_games(num)
        elif kind in ("groups", "communities"):
            ids = _group_games(num)
        elif kind == "experiences":     # Creator Dashboard links hold the universe ID
            ids = [int(num)]
        else:
            ids = _from_place(num)
    elif text.isdigit():
        ids = _from_place(text) or [int(text)]
    elif re.fullmatch(r"@?\w{3,20}", text):
        d = request("https://users.roblox.com/v1/usernames/users",
                    {"usernames": [text.lstrip("@")], "excludeBannedUsers": False})["data"]
        if not d:
            raise RobloxError("No Roblox user is named “%s”." % text)
        ids = _user_games(d[0]["id"])
    else:
        raise RobloxError("That doesn't look like a Roblox link, ID, or username.")
    games = list(game_stats(dict.fromkeys(ids)).values()) if ids else []
    if not games:
        raise RobloxError("No public games found there. If the game belongs to a group, "
                          "paste the group's link instead.")
    return sorted(games, key=lambda g: -g["visits"])


def _from_place(num):
    try:
        uid = request("https://apis.roblox.com/universes/v1/places/%s/universe" % num)["universeId"]
    except RobloxError as e:
        if e.status in (400, 404):
            return []
        raise
    return [uid] if uid else []


# ---------- analytics, needs an API key ----------

class Analytics:
    """Open Cloud analytics. Roblox allows 30 requests a minute per key owner."""

    def __init__(self, key, gap=2.1):
        self.key, self.gap, self._last = key, gap, 0

    def _call(self, path, body=None):
        wait = self._last + self.gap - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        try:
            return request(ANALYTICS + path, body, {"x-api-key": self.key})
        finally:
            self._last = time.monotonic()

    def daily(self, uid, metric, start, end, breakdown=None):
        """[(day, breakdown value or None, value)] for start <= day < end."""
        body = {"metric": metric, "granularity": "OneDay",
                "startTime": "%sT00:00:00Z" % start, "endTime": "%sT00:00:00Z" % end}
        if breakdown:
            body["breakdown"] = [breakdown]
        op = self._call("v1/universes/%d/metrics" % uid, body)
        for _ in range(30):
            if op.get("done"):
                break
            op = self._call(op["path"])
        else:
            raise RobloxError("Roblox took too long to answer. The next sync will try again.")
        if op.get("error"):
            raise RobloxError(op["error"].get("message") or "The query failed.",
                              code=op["error"].get("code"))
        out = []
        for series in op["response"].get("values") or []:
            b = series.get("breakdowns") or []
            label = (b[0].get("displayValue") or b[0].get("value")) if b else None
            for p in series.get("dataPoints") or []:
                if p.get("value") is not None:
                    out.append((p["time"][:10], label, float(p["value"])))
        return out
