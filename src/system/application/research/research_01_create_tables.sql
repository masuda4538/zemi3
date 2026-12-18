-- 情報収集アプリ(research) SQLite 版テーブル作成
-- ルール: テーブル名はすべて research_ で始める。DROP・TRUNCATE は書かない。
-- 接続ごとに PRAGMA foreign_keys = ON; を実行すること（SQLiteは既定でOFF）。

PRAGMA foreign_keys = ON;

-- 1. 記事（url_hash = URLのSHA-256で重複排除）
CREATE TABLE IF NOT EXISTS research_articles (
    article_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    url_hash      TEXT    NOT NULL UNIQUE,
    region        TEXT    NOT NULL CHECK (region IN ('jp', 'global')),
    category      TEXT    NOT NULL,
    title         TEXT    NOT NULL,
    description   TEXT,
    source        TEXT    NOT NULL DEFAULT '',
    url           TEXT    NOT NULL,
    image_url     TEXT,                                  -- http(s) のURLのみ保存
    published_at  TEXT    NOT NULL,                      -- ISO 8601
    is_trending   INTEGER NOT NULL DEFAULT 0,
    views_count   INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_research_articles_region_published ON research_articles (region, published_at);
CREATE INDEX IF NOT EXISTS idx_research_articles_category ON research_articles (category);

-- 2. ブックマーク
CREATE TABLE IF NOT EXISTS research_bookmarks (
    user_id     TEXT    NOT NULL,
    article_id  INTEGER NOT NULL REFERENCES research_articles (article_id) ON DELETE CASCADE,
    created_at  TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, article_id)
);

-- 3. 既読履歴
CREATE TABLE IF NOT EXISTS research_read_histories (
    user_id     TEXT    NOT NULL,
    article_id  INTEGER NOT NULL REFERENCES research_articles (article_id) ON DELETE CASCADE,
    read_at     TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, article_id)
);

-- 4. マイメモ
CREATE TABLE IF NOT EXISTS research_article_memos (
    user_id     TEXT    NOT NULL,
    article_id  INTEGER NOT NULL REFERENCES research_articles (article_id) ON DELETE CASCADE,
    memo        TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, article_id)
);

-- 5. カテゴリ閲覧回数
CREATE TABLE IF NOT EXISTS research_category_visits (
    user_id      TEXT    NOT NULL,
    category     TEXT    NOT NULL,
    visit_count  INTEGER NOT NULL DEFAULT 0,
    updated_at   TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, category)
);

-- 6. 用語辞書
CREATE TABLE IF NOT EXISTS research_glossary_terms (
    term_id     INTEGER PRIMARY KEY AUTOINCREMENT,
    term        TEXT NOT NULL UNIQUE,
    category    TEXT NOT NULL,
    summary     TEXT NOT NULL,
    detail      TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 7. 用語の別名
CREATE TABLE IF NOT EXISTS research_glossary_aliases (
    alias_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    term_id   INTEGER NOT NULL REFERENCES research_glossary_terms (term_id) ON DELETE CASCADE,
    alias     TEXT    NOT NULL UNIQUE
);

-- 8. AI要約・翻訳のキャッシュ
CREATE TABLE IF NOT EXISTS research_ai_caches (
    cache_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id  INTEGER NOT NULL REFERENCES research_articles (article_id) ON DELETE CASCADE,
    kind        TEXT    NOT NULL CHECK (kind IN ('summary', 'translation')),
    content     TEXT    NOT NULL,
    created_at  TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (article_id, kind)
);

-- 9. ユーザー設定
CREATE TABLE IF NOT EXISTS research_user_settings (
    user_id        TEXT NOT NULL,
    setting_key    TEXT NOT NULL,
    setting_value  TEXT NOT NULL,
    updated_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, setting_key)
);

-- 10. 記事取得ログ
CREATE TABLE IF NOT EXISTS research_fetch_logs (
    log_id         INTEGER PRIMARY KEY AUTOINCREMENT,
    region         TEXT    NOT NULL,
    status         TEXT    NOT NULL CHECK (status IN ('success', 'error')),
    added_count    INTEGER NOT NULL DEFAULT 0,
    error_message  TEXT,
    fetched_at     TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_research_fetch_logs_fetched_at ON research_fetch_logs (fetched_at);

-- 11. 分析キーワード定義
CREATE TABLE IF NOT EXISTS research_analytics_keywords (
    keyword_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    label       TEXT    NOT NULL UNIQUE,
    pattern     TEXT    NOT NULL,                        -- JS正規表現の本体（大文字小文字無視）
    color       TEXT    NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0
);

-- 12. トレンドのスナップショット
CREATE TABLE IF NOT EXISTS research_trend_snapshots (
    snapshot_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    region         TEXT    NOT NULL,
    snapshot_date  TEXT    NOT NULL,
    category       TEXT    NOT NULL,
    article_count  INTEGER NOT NULL DEFAULT 0,
    UNIQUE (region, snapshot_date, category)
);
