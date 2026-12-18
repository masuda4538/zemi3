"""【開発・確認用】schema.sql から app.db を作り直し、サンプルデータを投入する。

注意: 既存の db/app.db (実際の学習データ) を削除して置き換えます。
      通常は実行不要です (server.py が app.db を自動作成します)。
      実行するには --force が必要です:  python3 db/seed.py --force
"""
import sqlite3, json, os, sys
from datetime import date, timedelta

here = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(here, "app.db")
if "--force" not in sys.argv:
    sys.exit("db/app.db を削除して作り直します。実行するなら --force を付けてください。")
if os.path.exists(path):
    os.remove(path)
con = sqlite3.connect(path)
con.executescript(open(os.path.join(here, "schema.sql"), encoding="utf-8").read())
today = date.today()
d = lambda n: (today - timedelta(days=n)).isoformat()

con.executemany("INSERT INTO decks (id,name,description,created_at,deck_type) VALUES (?,?,?,?,?)", [
    ("deck-1", "英単語 Basic", "日常英会話と基本単語", "2026-10-20", "study"),
    ("deck-2", "基本情報技術者試験", "テクノロジ系・ストラテジ系用語", "2026-10-22", "study"),
    ("deck-3", "計算ドリル", "暗算と公式適用トレーニング", "2026-10-23", "study"),
    ("deck-4", "基礎力チェックテスト", "一気に解いて最後にまとめて採点するテスト", "2026-10-24", "test"),
])
Q = "INSERT INTO questions (id,deck_id,format,front,back,prompt,correct_index,text_correct,explanation,stage,due) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
con.executemany(Q, [
    ("q-101","deck-1","CARD","Meticulous","細部まで行き届いた、極めて細心な",None,None,None,"Synonym: careful, precise",2,"2026-10-24"),
    ("q-102","deck-1","CARD","Reluctant","乗り気でない、気が進まない (to do)",None,None,None,"be reluctant to do ~",0,"2026-10-23"),
    ("q-201","deck-2","QUIZ_SINGLE",None,None,"リレーショナルデータベースにおける「主キー(Primary Key)」の特性として適切なものはどれか？",0,None,"主キーはNOT NULLおよびUNIQUE制約を持ちます。",1,"2026-10-23"),
    ("q-301","deck-3","QUIZ_TEXT",None,None,"12 × 15 の計算結果を入力してください。",None,"180","12×10 + 12×5 = 120 + 60 = 180",0,"2026-10-23"),
    ("q-401","deck-4","QUIZ_SINGLE",None,None,"日本の首都はどこか？",1,None,"日本の首都は東京です。",0,"2026-10-24"),
    ("q-402","deck-4","QUIZ_SINGLE",None,None,"2進数の「1010」を10進数で表すとどれか？",2,None,"8 + 2 = 10 です。",0,"2026-10-24"),
    ("q-403","deck-4","QUIZ_TEXT",None,None,"7 × 8 の計算結果を入力してください。",None,"56","7×8 = 56 です。",0,"2026-10-24"),
    ("q-404","deck-4","QUIZ_TEXT",None,None,"「Hello」を日本語で言うと？（ひらがな3文字）",None,"こんにちは","「こんにちは」です。",0,"2026-10-24"),
])
con.executemany("INSERT INTO question_options VALUES (?,?,?)",
    [("q-201", i, t) for i, t in enumerate(["非空かつ一意である","重複を許容する","ヌル(NULL)値を保持できる","暗号化が必須である"])]
    + [("q-401", i, t) for i, t in enumerate(["大阪","東京","京都","名古屋"])]
    + [("q-402", i, t) for i, t in enumerate(["8","9","10","12"])])
con.execute("INSERT INTO question_notes (question_id, body) VALUES ('q-101','過去ミス: 細いと聞き間違えがち')")

offsets = [8, 14, 10, 15, 19, 22, 12]
con.executemany("INSERT INTO history_logs VALUES (?,?)", [(d(6 - i), c) for i, c in enumerate(offsets)])
con.execute("INSERT INTO user_stats VALUES (1,4,?,12,100,84)", (d(0),))
con.executemany("INSERT INTO badges (id,title,description,icon,unlocked) VALUES (?,?,?,?,?)", [
    ("b1","初陣の証","初めて問題セッションを完了する","shield-check",1),
    ("b2","継続は力なり","3日連続学習を達成","flame",1),
    ("b3","暗記マスター","累計50問に正解する","award",0),
])
con.executemany("INSERT INTO settings VALUES (?,?)", [
    ("audioSoundEnabled", "true"), ("dueOnlyStudyEnabled", "false"),
    ("srsMode", '"default"'), ("srsIntervals", json.dumps([0,1,3,7,14])),
    ("srsGrowthFactor", "2"), ("dopagakiSpeed", "1"),
])
con.commit()
print("created:", path)
for t in ["decks","test_results","questions","question_options","question_notes","history_logs","badges","settings"]:
    print(f"  {t}: {con.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]} rows")
print(con.execute("SELECT * FROM v_deck_summary").fetchall())
