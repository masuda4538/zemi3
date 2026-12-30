"""学習データ (ブラウザの state / prefs) と SQLite (db/app.db) の相互変換。

- save_state(): ブラウザから届いた state を検証・正規化し、1トランザクションで全テーブルを置き換える
- load_state(): テーブルから state を組み立てて返す (ブラウザが従来 localStorage に持っていた形と同じ)
- save_prefs() / load_prefs(): 設定 (settings テーブルの key-value)

標準ライブラリのみ。
"""
import json
import os
import re
import sqlite3
import time
from datetime import date

SCHEMA_VERSION = 1  # db/schema.sql の PRAGMA user_version と一致させる
ROOT = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(ROOT, "db", "app.db")
SCHEMA_PATH = os.path.join(ROOT, "db", "schema.sql")

FORMATS = ("CARD", "QUIZ_SINGLE", "QUIZ_TEXT")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

DECK_KNOWN = {"id", "name", "desc", "createdAt", "type", "testHistory"}
Q_KNOWN = {"id", "deckId", "format", "front", "back", "prompt", "options",
           "correctIndex", "textCorrect", "explanation", "stage", "due", "notes"}
TOP_KNOWN = {"streak", "lastStudiedDate", "todayCount", "totalAnswered", "totalCorrect",
             "decks", "questions", "historyLogs", "studyDetailLogs", "badges"}
STATE_EXTRA_KEY = "_stateExtra"  # settings テーブル内の内部キー (prefs の対象外)
NOT_INTERNAL = "key NOT LIKE '\\_%' ESCAPE '\\'"


class DataError(ValueError):
    """クライアントから届いたデータが不正 (HTTP 400 にする)"""


# ---------------------------------------------------------------- 接続・初期化
def connect():
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init():
    """db/app.db が無ければ schema.sql から作成。スキーマ版が違う古い DB は退避して作り直す。"""
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    if os.path.exists(DB_PATH) and os.path.getsize(DB_PATH) > 0:
        con = sqlite3.connect(DB_PATH)
        try:
            ver = con.execute("PRAGMA user_version").fetchone()[0]
        finally:
            con.close()
        if ver == SCHEMA_VERSION:
            return
        backup = f"{DB_PATH}.old-{time.strftime('%Y%m%d-%H%M%S')}"
        os.replace(DB_PATH, backup)
        print(f"  ※ 古い形式の db/app.db を {os.path.basename(backup)} に退避し、新しく作成します")
    con = sqlite3.connect(DB_PATH)
    try:
        with open(SCHEMA_PATH, encoding="utf-8") as f:
            con.executescript(f.read())
        con.execute("PRAGMA journal_mode = WAL")
        con.commit()
    finally:
        con.close()


# ---------------------------------------------------------------- 値の正規化
def _str(v, default=""):
    if v is None:
        return default
    return v if isinstance(v, str) else str(v)


def _int(v, default=0):
    if isinstance(v, bool):
        return int(v)
    try:
        return int(round(float(v)))
    except (TypeError, ValueError, OverflowError):
        return default


def _date(v, default):
    return v if isinstance(v, str) and DATE_RE.match(v) else default


def _extra(obj, known):
    return {k: v for k, v in obj.items() if k not in known}


def _norm_deck(d):
    if not isinstance(d, dict) or not _str(d.get("id")):
        return None
    out = {
        "id": _str(d["id"]),
        "name": _str(d.get("name")),
        "desc": _str(d.get("desc")),
        "createdAt": _str(d.get("createdAt"), date.today().isoformat()),
        "type": "test" if d.get("type") == "test" else "study",
    }
    hist = d.get("testHistory")
    if isinstance(hist, list) or out["type"] == "test":
        rows = []
        for r in hist if isinstance(hist, list) else []:
            if not isinstance(r, dict):
                continue
            rows.append({
                "date": _date(r.get("date"), date.today().isoformat()),
                "percent": min(100, max(0, _int(r.get("percent")))),
                "correct": max(0, _int(r.get("correct"))),
                "total": max(0, _int(r.get("total"))),
                "seconds": max(0, _int(r.get("seconds"))),
            })
        out["testHistory"] = rows
    out.update(_extra(d, DECK_KNOWN))
    return out


def _norm_question(q):
    if not isinstance(q, dict) or not _str(q.get("id")):
        return None
    qid, fmt = _str(q["id"]), q.get("format")
    if fmt not in FORMATS:
        raise DataError(f"問題 {qid} の形式が未対応です: {fmt!r}")
    notes = q.get("notes")
    out = {
        "id": qid,
        "deckId": _str(q.get("deckId")),
        "format": fmt,
        "explanation": _str(q.get("explanation")),
        "stage": max(0, _int(q.get("stage"))),
        "due": _date(q.get("due"), date.today().isoformat()),
        "notes": [_str(n) for n in notes if n is not None] if isinstance(notes, list) else [],
    }
    if fmt == "CARD":
        out["front"], out["back"] = _str(q.get("front")), _str(q.get("back"))
    elif fmt == "QUIZ_SINGLE":
        opts = q.get("options")
        out["prompt"] = _str(q.get("prompt"))
        out["options"] = [_str(o) for o in opts] if isinstance(opts, list) else []
        out["correctIndex"] = _int(q.get("correctIndex"))
    else:
        out["prompt"], out["textCorrect"] = _str(q.get("prompt")), _str(q.get("textCorrect"))
    out.update(_extra(q, Q_KNOWN))
    return out


# ---------------------------------------------------------------- 読み出し
def load_state(con):
    """DB から state を組み立てる。まだ一度も保存されていなければ None。"""
    st = con.execute("SELECT * FROM user_stats WHERE id = 1").fetchone()
    if st is None:
        return None

    hist = {}
    for r in con.execute("SELECT deck_id, taken_on, correct, total, percent, seconds "
                         "FROM test_results ORDER BY id"):
        hist.setdefault(r["deck_id"], []).append({
            "date": r["taken_on"], "percent": r["percent"], "correct": r["correct"],
            "total": r["total"], "seconds": r["seconds"]})
    decks = []
    for r in con.execute("SELECT * FROM decks ORDER BY position, rowid"):
        d = {"id": r["id"], "name": r["name"], "desc": r["description"],
             "createdAt": r["created_at"], "type": r["deck_type"]}
        if r["deck_type"] == "test" or r["id"] in hist:
            d["testHistory"] = hist.get(r["id"], [])
        d.update(json.loads(r["extra"] or "{}"))
        decks.append(d)

    options, notes = {}, {}
    for r in con.execute("SELECT question_id, text FROM question_options ORDER BY question_id, position"):
        options.setdefault(r["question_id"], []).append(r["text"])
    for r in con.execute("SELECT question_id, body FROM question_notes ORDER BY id"):
        notes.setdefault(r["question_id"], []).append(r["body"])
    questions = []
    for r in con.execute("SELECT * FROM questions ORDER BY position, rowid"):
        q = {"id": r["id"], "deckId": r["deck_id"], "format": r["format"],
             "explanation": r["explanation"], "stage": r["stage"], "due": r["due"],
             "notes": notes.get(r["id"], [])}
        if r["format"] == "CARD":
            q["front"], q["back"] = r["front"], r["back"]
        elif r["format"] == "QUIZ_SINGLE":
            q["prompt"], q["options"] = r["prompt"], options.get(r["id"], [])
            q["correctIndex"] = r["correct_index"]
        else:
            q["prompt"], q["textCorrect"] = r["prompt"], r["text_correct"]
        q.update(json.loads(r["extra"] or "{}"))
        questions.append(q)

    detail = {}
    for r in con.execute("SELECT * FROM study_detail_logs ORDER BY date, position"):
        detail.setdefault(r["date"], []).append({
            "questionId": r["question_id"], "deckId": r["deck_id"], "deckName": r["deck_name"],
            "title": r["title"], "format": r["format"],
            "count": r["count"], "correctCount": r["correct_count"]})

    state = {
        "streak": st["streak"],
        "lastStudiedDate": st["last_studied_date"],
        "todayCount": st["today_count"],
        "totalAnswered": st["total_answered"],
        "totalCorrect": st["total_correct"],
        "decks": decks,
        "questions": questions,
        "historyLogs": [{"date": r["date"], "count": r["count"]}
                        for r in con.execute("SELECT date, count FROM history_logs ORDER BY date")],
        "studyDetailLogs": detail,
        "badges": [{"id": r["id"], "title": r["title"], "desc": r["description"], "icon": r["icon"],
                    "unlocked": bool(r["unlocked"]),
                    **({"unlockedAt": r["unlocked_at"]} if r["unlocked_at"] else {})}
                   for r in con.execute("SELECT * FROM badges ORDER BY position, rowid")],
    }
    row = con.execute("SELECT value FROM settings WHERE key = ?", (STATE_EXTRA_KEY,)).fetchone()
    if row:
        state.update(json.loads(row["value"]))
    return state


def load_prefs(con):
    rows = con.execute(f"SELECT key, value FROM settings WHERE {NOT_INTERNAL}").fetchall()
    if not rows:
        return None
    return {r["key"]: json.loads(r["value"]) for r in rows}


# ---------------------------------------------------------------- 書き込み
def save_state(con, s):
    """state を検証して全テーブルを置き換える (1トランザクション)。結果の件数を返す。"""
    if not isinstance(s, dict):
        raise DataError("state がオブジェクトではありません")
    if not isinstance(s.get("decks"), list) or not isinstance(s.get("questions"), list):
        raise DataError("decks / questions が配列ではありません")

    today = date.today().isoformat()
    decks, seen = [], set()
    for d in s["decks"]:
        nd = _norm_deck(d)
        if nd and nd["id"] not in seen:
            seen.add(nd["id"])
            decks.append(nd)
    deck_ids = seen

    questions, seen, dropped = [], set(), 0
    for q in s["questions"]:
        nq = _norm_question(q)
        if nq is None or nq["id"] in seen:
            dropped += 1
        elif nq["deckId"] not in deck_ids:
            dropped += 1  # 所属デッキが無い問題は画面に出ないので保存しない
        else:
            seen.add(nq["id"])
            questions.append(nq)

    history, seen = [], set()
    for h in s.get("historyLogs") if isinstance(s.get("historyLogs"), list) else []:
        if isinstance(h, dict) and isinstance(h.get("date"), str) and h["date"] not in seen:
            seen.add(h["date"])
            history.append((h["date"], max(0, _int(h.get("count")))))

    details = []
    raw_detail = s.get("studyDetailLogs")
    if isinstance(raw_detail, dict):
        for day, entries in raw_detail.items():
            if not isinstance(entries, list):
                continue
            seen = set()
            for pos, e in enumerate(entries):
                if not isinstance(e, dict) or not _str(e.get("questionId")) or e["questionId"] in seen:
                    continue
                seen.add(e["questionId"])
                details.append((day, _str(e["questionId"]), _str(e.get("deckId")), _str(e.get("deckName")),
                                _str(e.get("title")), _str(e.get("format"), "CARD"),
                                max(0, _int(e.get("count"))), max(0, _int(e.get("correctCount"))), pos))

    badges, seen = [], set()
    for b in s.get("badges") if isinstance(s.get("badges"), list) else []:
        if isinstance(b, dict) and _str(b.get("id")) and b["id"] not in seen:
            seen.add(b["id"])
            badges.append((b["id"], _str(b.get("title")), _str(b.get("desc")), _str(b.get("icon")),
                           1 if b.get("unlocked") else 0, _str(b.get("unlockedAt")) or None))

    state_extra = _extra(s, TOP_KNOWN)

    with con:  # 例外が出れば全体をロールバック
        old = load_state(con)
        old_q = {q["id"]: q for q in old["questions"]} if old else {}
        old_created = {r["id"]: r["created_at"] for r in con.execute("SELECT id, created_at FROM questions")}
        old_updated = {r["id"]: r["updated_at"] for r in con.execute("SELECT id, updated_at FROM questions")}
        old_note_time = {(r["question_id"], r["body"]): r["created_at"]
                         for r in con.execute("SELECT question_id, body, created_at FROM question_notes")}

        for t in ("study_detail_logs", "history_logs", "test_results", "question_notes",
                  "question_options", "questions", "decks", "badges", "user_stats"):
            con.execute(f"DELETE FROM {t}")
        con.execute("DELETE FROM settings WHERE key = ?", (STATE_EXTRA_KEY,))

        con.execute("INSERT INTO user_stats VALUES (1,?,?,?,?,?)", (
            max(0, _int(s.get("streak"))),
            _str(s.get("lastStudiedDate")) or None,
            max(0, _int(s.get("todayCount"))),
            max(0, _int(s.get("totalAnswered"))),
            max(0, _int(s.get("totalCorrect")))))

        for pos, d in enumerate(decks):
            con.execute("INSERT INTO decks (id,name,description,created_at,deck_type,position,extra) "
                        "VALUES (?,?,?,?,?,?,?)",
                        (d["id"], d["name"], d["desc"], d["createdAt"], d["type"], pos,
                         json.dumps(_extra(d, DECK_KNOWN), ensure_ascii=False)))
            for r in d.get("testHistory", []):
                con.execute("INSERT INTO test_results (deck_id,taken_on,correct,total,percent,seconds) "
                            "VALUES (?,?,?,?,?,?)",
                            (d["id"], r["date"], r["correct"], r["total"], r["percent"], r["seconds"]))

        now = time.strftime("%Y-%m-%d %H:%M:%S")
        for pos, q in enumerate(questions):
            unchanged = q["id"] in old_q and old_q[q["id"]] == q
            con.execute(
                "INSERT INTO questions (id,deck_id,format,front,back,prompt,correct_index,text_correct,"
                "explanation,stage,due,position,extra,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (q["id"], q["deckId"], q["format"], q.get("front"), q.get("back"), q.get("prompt"),
                 q.get("correctIndex"), q.get("textCorrect"), q["explanation"], q["stage"], q["due"], pos,
                 json.dumps(_extra(q, Q_KNOWN), ensure_ascii=False),
                 old_created.get(q["id"], now),
                 old_updated[q["id"]] if unchanged else now))
            for i, text in enumerate(q.get("options", [])):
                con.execute("INSERT INTO question_options VALUES (?,?,?)", (q["id"], i, text))
            for body in q["notes"]:
                con.execute("INSERT INTO question_notes (question_id,body,created_at) VALUES (?,?,?)",
                            (q["id"], body, old_note_time.get((q["id"], body), now)))

        con.executemany("INSERT INTO history_logs VALUES (?,?)", history)
        con.executemany("INSERT INTO study_detail_logs "
                        "(date,question_id,deck_id,deck_name,title,format,count,correct_count,position) "
                        "VALUES (?,?,?,?,?,?,?,?,?)", details)
        con.executemany("INSERT INTO badges (id,title,description,icon,unlocked,unlocked_at,position) "
                        "VALUES (?,?,?,?,?,?,?)", [b + (i,) for i, b in enumerate(badges)])
        if state_extra:
            con.execute("INSERT INTO settings VALUES (?,?)",
                        (STATE_EXTRA_KEY, json.dumps(state_extra, ensure_ascii=False)))

    return {"decks": len(decks), "questions": len(questions), "dropped": dropped}


def save_prefs(con, prefs):
    if not isinstance(prefs, dict):
        raise DataError("prefs がオブジェクトではありません")
    with con:
        con.execute(f"DELETE FROM settings WHERE {NOT_INTERNAL}")
        con.executemany("INSERT INTO settings VALUES (?,?)",
                        [(k, json.dumps(v, ensure_ascii=False)) for k, v in prefs.items()
                         if isinstance(k, str) and k and not k.startswith("_")])
    return {"keys": len(prefs)}
