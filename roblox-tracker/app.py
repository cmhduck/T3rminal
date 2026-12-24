#!/usr/bin/env python3
"""Stud Ledger: tracks your Roblox games' stats and the money they make.

Run `python3 app.py`. Add --phone to open it on your phone too, or --demo to look
around with sample data.
"""
import argparse
import hmac
import json
import math
import os
import re
import secrets
import socket
import sys
import tempfile
import threading
import time
import webbrowser
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from tracker import demo, roblox, stats
from tracker.db import DB
from tracker.sync import Syncer, today

WEB = Path(__file__).resolve().parent / "web"
FILES = {"/": ("index.html", "text/html; charset=utf-8"),
         "/app.js": ("app.js", "text/javascript; charset=utf-8"),
         "/style.css": ("style.css", "text/css; charset=utf-8"),
         "/outfit.woff2": ("outfit.woff2", "font/woff2"),
         "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
         "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
         **{"/icon-%d.png" % n: ("icon-%d.png" % n, "image/png") for n in (180, 192, 512)}}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; "
       "connect-src 'self'; manifest-src 'self'; worker-src 'self'; img-src 'self' https://*.rbxcdn.com data:; "
       "frame-ancestors 'none'; base-uri 'none'; form-action 'none'")


class Bad(Exception):
    """A request the user can fix. The message is shown to them."""


def number(v, what, whole=False):
    try:
        n = float(v or 0)
    except (TypeError, ValueError):
        n = math.nan
    if not 0 <= n < 1e12:
        raise Bad("%s must be a number that isn't negative." % what)
    return round(n) if whole else n


class Lock:
    """Passcode sign-in, used when other devices can reach the app."""
    TRIES, WAIT = 5, 60

    def __init__(self, db, renew=False):
        self.db, self.fails, self.until, self.mutex = db, 0, 0, threading.Lock()
        if renew or not db.get("passcode"):
            db.set("passcode", "%08d" % secrets.randbelow(10 ** 8))
            db.set("session", secrets.token_urlsafe(32))    # signs every device out
        self.passcode, self.session = db.get("passcode"), db.get("session")

    def sign_in(self, text):
        """Returns the session token. Five misses in a row mean a minute's wait."""
        with self.mutex:
            if time.monotonic() < self.until:
                raise Bad("Too many tries. Wait a minute, then try again.")
            given = re.sub(r"\D", "", str(text))
            if not hmac.compare_digest(given.encode(), self.passcode.encode()):
                self.fails += 1
                if self.fails >= self.TRIES:
                    self.fails, self.until = 0, time.monotonic() + self.WAIT
                raise Bad("That passcode isn't right.")
            self.fails = 0
            return self.session

    def allows(self, cookies):
        for c in (cookies or "").split(";"):
            name, _, value = c.strip().partition("=")
            if name == "stud_session" and hmac.compare_digest(value.encode(), self.session.encode()):
                return True
        return False


class App:
    def __init__(self, db, is_demo=False, lock=None):
        self.db, self.demo, self.lock = db, is_demo, lock
        self.sync = Syncer(db, enabled=not is_demo)

    def status(self):
        d = self.db
        return dict(self.sync.status, errors=list(self.sync.errors.values()), demo=self.demo,
                    has_key=bool(d.get("api_key")), last_snapshot=int(d.get("last_snapshot", 0)),
                    last_analytics=int(d.get("last_analytics", 0)))

    def get(self, path, query):
        if path == "/api/status":
            return self.status()
        days = query.get("days", ["30"])[0]
        days = int(days) if days.isdigit() and int(days) <= 1500 else 30
        if path == "/api/overview":
            return dict(stats.overview(self.db, days), status=self.status())
        m = re.fullmatch(r"/api/games/(\d+)", path)
        if m:
            g = stats.game(self.db, int(m[1]), days)
            return g and dict(g, status=self.status())
        return None

    def post(self, path, b):
        now = int(time.time())
        if path == "/api/login" and self.lock:
            self.lock.sign_in(b.get("passcode", ""))
        elif path == "/api/refresh":
            self.sync.refresh()
        elif path == "/api/lookup":
            self._live_only()
            have = {g["universe_id"] for g in self.db.rows("SELECT universe_id FROM games")}
            return {"games": [dict(g, tracked=g["universe_id"] in have)
                              for g in roblox.lookup(str(b.get("text", "")))]}
        elif path == "/api/games":
            self._live_only()
            ids = [i for i in b.get("ids", []) if isinstance(i, int)][:200]
            for g in roblox.game_stats(ids).values():
                self.db.add_game(g, now)
                self.db.add_snapshot(g, now)
            self.sync.refresh()
        elif path == "/api/ledger":
            self._ledger(b, now)
        elif path == "/api/settings":
            self._settings(b, now)
        else:
            return None
        return {"ok": True}

    def delete(self, path):
        m = re.fullmatch(r"/api/(games|ledger)/(\d+)", path)
        if m and m[1] == "games":
            self.db.remove_game(int(m[2]))
        elif m:
            with self.db.write() as c:
                c.execute("DELETE FROM ledger WHERE id=?", (int(m[2]),))
        elif path == "/api/key":
            self.db.set("api_key", None)
            self.sync.errors.pop("analytics", None)
        elif path == "/api/balance":
            self.db.set("balance", None)
        else:
            return None
        return {"ok": True}

    def _live_only(self):
        if self.demo:
            raise Bad("You're looking at sample data. Restart without --demo to track your own games.")

    def _ledger(self, b, now):
        kind = b.get("kind")
        if kind not in ("earning", "cashout", "cost"):
            raise Bad("Choose what kind of entry this is.")
        try:
            day = date.fromisoformat(str(b.get("day")))
        except ValueError:
            raise Bad("Pick a date.")
        if (day - today()).days > 1:        # allow for time zones ahead of UTC
            raise Bad("The date can't be in the future.")
        robux, usd = number(b.get("robux"), "Robux", True), number(b.get("usd"), "Dollars")
        if kind == "earning":
            usd = 0
        if not robux and not usd:
            raise Bad("Enter an amount.")
        uid = b.get("game")
        uid = uid if isinstance(uid, int) else None
        with self.db.write() as c:
            c.execute("INSERT INTO ledger (day, kind, robux, usd, note, universe_id, created_at) "
                      "VALUES (?,?,?,?,?,?,?)", (day.isoformat(), kind, robux, usd,
                                                 str(b.get("note") or "")[:200], uid, now))

    def _settings(self, b, now):
        if "rate" in b:
            rate = number(b["rate"], "The rate")
            if not 0 < rate < 1:
                raise Bad("The rate is dollars per Robux, such as 0.0038.")
            self.db.set("rate", rate)
        if b.get("balance") not in (None, ""):
            self.db.set("balance", number(b["balance"], "The balance", True))
            self.db.set("balance_day", today().isoformat())
            self.db.set("balance_at", now)
        if b.get("api_key"):
            self._live_only()
            key = "".join(str(b["api_key"]).split())
            if not key.isascii() or len(key) < 20:
                raise Bad("That doesn't look like a full API key. Copy it again from Roblox.")
            self.db.set("api_key", key)
            self.sync.refresh()


def handler(app, port):
    hosts = {"127.0.0.1:%d" % port, "localhost:%d" % port}

    class Handler(BaseHTTPRequestHandler):
        timeout = 30

        def log_message(self, *a):
            pass

        def _known_host(self):
            # With a passcode any address is fine: the cookie only goes to the address
            # that set it. Without one, accept only our own (stops DNS rebinding).
            return bool(app.lock) or self.headers.get("Host") in hosts

        def _send(self, code, body, ctype="application/json", cookie=None):
            if not isinstance(body, bytes):
                body = json.dumps(body).encode()
            self.send_response(code)
            for k, v in (("Content-Type", ctype), ("Content-Length", str(len(body))),
                         ("Cache-Control", "no-store"), ("Content-Security-Policy", CSP),
                         ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")):
                self.send_header(k, v)
            if cookie:
                https = self.headers.get("X-Forwarded-Proto") == "https"
                self.send_header("Set-Cookie", "stud_session=%s; Path=/; Max-Age=31536000; HttpOnly; "
                                               "SameSite=Strict%s" % (cookie, "; Secure" if https else ""))
            self.end_headers()
            self.wfile.write(body)

        def _run(self, fn):
            # Other websites must not be able to read or change this data.
            origin, host = self.headers.get("Origin"), self.headers.get("Host")
            # A proxy such as Tailscale may pass the public address separately. Another
            # site can't fake that header without a preflight, which we never approve.
            ours = {host, self.headers.get("X-Forwarded-Host")} if app.lock else hosts
            if not self._known_host() or (origin and origin.split("://")[-1] not in ours):
                return self._send(403, {"error": "Open this app at http://localhost:%d" % port})
            signing_in = self.command == "POST" and self.path == "/api/login"
            if app.lock and not signing_in and not app.lock.allows(self.headers.get("Cookie")):
                return self._send(401, {"error": "Enter your passcode to continue."})
            try:
                out = fn()
            except (Bad, roblox.RobloxError) as e:
                return self._send(400, {"error": str(e)})
            except Exception as e:
                print("Error handling %s: %r" % (self.path, e), file=sys.stderr)
                return self._send(500, {"error": "Something broke in the app. The terminal "
                                                 "window has the details."})
            if out is None:
                return self._send(404, {"error": "Not found."})
            self._send(200, out, cookie=app.lock.session if app.lock and signing_in else None)

        def do_GET(self):
            u = urlsplit(self.path)
            if u.path in FILES and self._known_host():
                name, ctype = FILES[u.path]
                return self._send(200, (WEB / name).read_bytes(), ctype)
            self._run(lambda: app.get(u.path, parse_qs(u.query)))

        def do_POST(self):
            def go():
                if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    raise Bad("Expected JSON.")
                size = int(self.headers.get("Content-Length") or 0)
                if size > 100000:
                    raise Bad("That's too much data.")
                try:
                    body = json.loads(self.rfile.read(size) or b"{}")
                except ValueError:
                    body = None
                if not isinstance(body, dict):
                    raise Bad("Expected JSON.")
                return app.post(urlsplit(self.path).path, body)
            self._run(go)

        def do_DELETE(self):
            self._run(lambda: app.delete(urlsplit(self.path).path))

    return Handler


def network_address():
    """This computer's address on the local network. Nothing is sent."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
            return s.getsockname()[0]
        except OSError:
            return None


def main():
    p = argparse.ArgumentParser(description="Track your Roblox games' stats and earnings.")
    p.add_argument("--port", type=int, default=8787)
    p.add_argument("--demo", action="store_true", help="explore with made-up sample data")
    p.add_argument("--phone", action="store_true",
                   help="let your phone open the app over Wi-Fi, protected by a passcode")
    p.add_argument("--new-passcode", action="store_true",
                   help="with --phone: change the passcode and sign out every device")
    p.add_argument("--no-browser", action="store_true", help="don't open the page automatically")
    a = p.parse_args()

    if a.demo:
        folder = Path(tempfile.mkdtemp(prefix="stud-ledger-demo-"))
    else:
        # Outside the project folder, so your API key can't be committed by accident.
        folder = Path(os.environ.get("STUD_LEDGER_DIR") or Path.home() / ".stud-ledger")
        folder.mkdir(parents=True, exist_ok=True)
        os.chmod(folder, 0o700)
    db = DB(folder / "ledger.db")
    os.chmod(folder / "ledger.db", 0o600)
    if a.demo:
        demo.fill(db)
    lock = Lock(db, a.new_passcode) if a.phone or a.new_passcode else None
    app = App(db, a.demo, lock)
    try:
        server = ThreadingHTTPServer(("0.0.0.0" if lock else "127.0.0.1", a.port), handler(app, a.port))
    except OSError:
        sys.exit("Port %d is in use. The app may already be running at http://localhost:%d. "
                 "Otherwise, try --port %d." % (a.port, a.port, a.port + 1))
    app.sync.start()
    url = "http://localhost:%d" % a.port
    print("Stud Ledger is running at %s\nYour data is saved in %s" % (url, folder))
    if lock:
        ip = network_address()
        print("\nOn your phone, on the same Wi-Fi, open %s\nPasscode: %s %s\n" % (
            "http://%s:%d" % (ip, a.port) if ip else "this computer's network address, port %d" % a.port,
            lock.passcode[:4], lock.passcode[4:]))
    print("Press Ctrl+C to stop.", flush=True)
    if not a.no_browser:
        threading.Timer(0.5, webbrowser.open, (url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
