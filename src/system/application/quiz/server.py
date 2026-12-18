#!/usr/bin/env python3
"""ローカル用サーバー: アプリの配信 + デッキ共有ライブラリ (標準ライブラリのみ)

使い方:
    python3 server.py                    # 同じネットワークの端末からも接続可 (0.0.0.0:8000)
    python3 server.py --host 127.0.0.1   # このPCだけで使う
    python3 server.py --port 8080

共有デッキは db/shared.db (SQLite) に保存されます。
学習データ (デッキ・問題・学習履歴・設定) は db/app.db (SQLite) に保存されます。
認証はありません。信頼できるネットワーク(自宅・社内LAN)内でのみ使ってください。
"""
import argparse
import json
import mimetypes
import os
import re
import socket
import sqlite3
import threading
import uuid
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

import appdata

ROOT = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(ROOT, "db", "shared.db")
MAX_BODY = 5 * 1024 * 1024  # 5MB
MAX_DATA_BODY = 20 * 1024 * 1024  # 学習データ(state)の保存は 20MB まで
MAX_QUESTIONS = 2000
ID_RE = re.compile(r"^[0-9a-f]{32}$")
# 配信してよいもの (db/ や server.py 自体は配信しない)
STATIC_FILES = {"/": "index.html", "/index.html": "index.html"}
STATIC_PREFIXES = ("/css/", "/js/")

_db_lock = threading.Lock()


def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with _db_lock, db() as con:
        con.execute(
            """CREATE TABLE IF NOT EXISTS shared_decks (
                id             TEXT PRIMARY KEY,
                name           TEXT NOT NULL,
                description    TEXT NOT NULL DEFAULT '',
                deck_type      TEXT NOT NULL CHECK (deck_type IN ('study','test')),
                question_count INTEGER NOT NULL,
                publisher      TEXT NOT NULL DEFAULT '',
                payload        TEXT NOT NULL,
                created_at     TEXT NOT NULL
            )"""
        )


def validate_payload(data):
    """最低限の検証。詳細な検証・無害化は取り込み側(クライアント)でも行う。"""
    if not isinstance(data, dict) or data.get("app") != "quiz-deck":
        raise ValueError("デッキ共有形式ではありません")
    deck = data.get("deck")
    qs = data.get("questions")
    if not isinstance(deck, dict) or not isinstance(qs, list):
        raise ValueError("デッキ共有形式ではありません")
    name = deck.get("name")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("デッキ名がありません")
    if not qs:
        raise ValueError("問題がありません")
    if len(qs) > MAX_QUESTIONS:
        raise ValueError(f"問題数が多すぎます (上限 {MAX_QUESTIONS})")
    return {
        "name": name.strip()[:100],
        "description": str(deck.get("desc") or "")[:500],
        "deck_type": "test" if deck.get("type") == "test" else "study",
        "count": len(qs),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "QuizShare/1.0"

    # ---- helpers ----
    def _send_json(self, obj, status=HTTPStatus.OK):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _error(self, status, message):
        self._send_json({"error": message}, status)

    def _same_origin_ok(self):
        """他サイトからの書き込み(CSRF)を防ぐ: Origin があれば Host と一致を要求"""
        origin = self.headers.get("Origin")
        if not origin:
            return True
        host = self.headers.get("Host", "")
        return urlparse(origin).netloc == host

    def _read_json(self, limit):
        """リクエスト本文(JSON)を読む。問題があればエラー応答を返して None。"""
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._error(HTTPStatus.BAD_REQUEST, "invalid length")
            return None
        if length <= 0:
            self._error(HTTPStatus.BAD_REQUEST, "empty body")
            return None
        if length > limit:
            self._error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "データが大きすぎます")
            return None
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._error(HTTPStatus.BAD_REQUEST, "invalid json")
            return None

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))

    # ---- static ----
    def _serve_static(self, path):
        if path in STATIC_FILES:
            rel = STATIC_FILES[path]
        elif path.startswith(STATIC_PREFIXES):
            rel = path.lstrip("/")
        else:
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        full = os.path.realpath(os.path.join(ROOT, rel))
        allowed_roots = [os.path.realpath(os.path.join(ROOT, p)) for p in ("css", "js")]
        is_index = full == os.path.realpath(os.path.join(ROOT, "index.html"))
        if not (is_index or any(full.startswith(r + os.sep) for r in allowed_roots)):
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        if not os.path.isfile(full):
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        with open(full, "rb") as f:
            body = f.read()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    # ---- routes ----
    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path == "/api/health":
            return self._send_json({"ok": True, "app": "quiz-share"})
        if path == "/api/data":
            # 学習データ: まだ保存されていなければ state / prefs は null
            with _db_lock:
                con = appdata.connect()
                try:
                    payload = {"app": "quiz-share", "state": appdata.load_state(con),
                               "prefs": appdata.load_prefs(con)}
                finally:
                    con.close()
            return self._send_json(payload)
        if path == "/api/shared-decks":
            with _db_lock, db() as con:
                rows = con.execute(
                    "SELECT id,name,description,deck_type,question_count,publisher,created_at "
                    "FROM shared_decks ORDER BY created_at DESC"
                ).fetchall()
            return self._send_json({"decks": [dict(r) for r in rows]})
        m = re.fullmatch(r"/api/shared-decks/([^/]+)", path)
        if m:
            if not ID_RE.match(m.group(1)):
                return self._error(HTTPStatus.BAD_REQUEST, "invalid id")
            with _db_lock, db() as con:
                row = con.execute("SELECT payload FROM shared_decks WHERE id=?", (m.group(1),)).fetchone()
            if not row:
                return self._error(HTTPStatus.NOT_FOUND, "見つかりません")
            return self._send_json(json.loads(row["payload"]))
        if path.startswith("/api/"):
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        return self._serve_static(path)

    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        if path != "/api/shared-decks":
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        if not self._same_origin_ok():
            return self._error(HTTPStatus.FORBIDDEN, "forbidden")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self._error(HTTPStatus.BAD_REQUEST, "invalid length")
        if length <= 0:
            return self._error(HTTPStatus.BAD_REQUEST, "empty body")
        if length > MAX_BODY:
            return self._error(HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "データが大きすぎます (上限 5MB)")
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            publisher = str(body.get("publisher") or "")[:30] if isinstance(body, dict) else ""
            payload = body.get("payload") if isinstance(body, dict) else None
            meta = validate_payload(payload)
        except (ValueError, UnicodeDecodeError) as e:
            return self._error(HTTPStatus.BAD_REQUEST, str(e) or "invalid json")
        deck_id = uuid.uuid4().hex
        created = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with _db_lock, db() as con:
            con.execute(
                "INSERT INTO shared_decks (id,name,description,deck_type,question_count,publisher,payload,created_at) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (deck_id, meta["name"], meta["description"], meta["deck_type"], meta["count"],
                 publisher.strip(), json.dumps(payload, ensure_ascii=False), created),
            )
        return self._send_json({"id": deck_id}, HTTPStatus.CREATED)

    def do_PUT(self):
        path = unquote(urlparse(self.path).path)
        if path not in ("/api/state", "/api/prefs"):
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        if not self._same_origin_ok():
            return self._error(HTTPStatus.FORBIDDEN, "forbidden")
        body = self._read_json(MAX_DATA_BODY if path == "/api/state" else 1024 * 1024)
        if body is None:
            return
        key = "state" if path == "/api/state" else "prefs"
        if not isinstance(body, dict) or key not in body:
            return self._error(HTTPStatus.BAD_REQUEST, f"{key} がありません")
        try:
            with _db_lock:
                con = appdata.connect()
                try:
                    save = appdata.save_state if key == "state" else appdata.save_prefs
                    result = save(con, body[key])
                finally:
                    con.close()
        except appdata.DataError as e:
            return self._error(HTTPStatus.BAD_REQUEST, str(e))
        except sqlite3.Error as e:
            print(f"[db error] {e}")
            return self._error(HTTPStatus.INTERNAL_SERVER_ERROR, "データベースへの保存に失敗しました")
        if result.get("dropped"):
            print(f"  ※ 所属デッキが無い等の問題 {result['dropped']} 件は保存しませんでした")
        return self._send_json({"ok": True, **result})

    def do_DELETE(self):
        path = unquote(urlparse(self.path).path)
        m = re.fullmatch(r"/api/shared-decks/([0-9a-f]{32})", path)
        if not m:
            return self._error(HTTPStatus.NOT_FOUND, "not found")
        if not self._same_origin_ok():
            return self._error(HTTPStatus.FORBIDDEN, "forbidden")
        with _db_lock, db() as con:
            cur = con.execute("DELETE FROM shared_decks WHERE id=?", (m.group(1),))
        if cur.rowcount == 0:
            return self._error(HTTPStatus.NOT_FOUND, "見つかりません")
        return self._send_json({"deleted": True})


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # 実際には送信されない
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


def main():
    ap = argparse.ArgumentParser(description="クイズアプリ ローカルサーバー(デッキ共有付き)")
    ap.add_argument("--host", default="0.0.0.0", help="待ち受けアドレス (既定: 0.0.0.0 = 同じネットワークの端末からも接続可)")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()

    init_db()
    appdata.init()
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print("=" * 56)
    print(" クイズアプリ サーバー起動")
    print(f"  学習データ        : {os.path.relpath(appdata.DB_PATH, ROOT)} (SQLite)")
    print(f"  このPC            : http://localhost:{args.port}/")
    if args.host in ("0.0.0.0", ""):
        ip = lan_ip()
        if ip:
            print(f"  同じネットワーク  : http://{ip}:{args.port}/")
        print("  ※認証はありません。信頼できるネットワークでのみ使ってください。")
    print("  停止: Ctrl+C")
    print("=" * 56)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n停止しました")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
