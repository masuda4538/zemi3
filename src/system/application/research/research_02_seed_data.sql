-- 初期データ（SQLite版。何度流しても重複しない）

-- 分析キーワード5種（analytics.js の定義と同一）
INSERT OR IGNORE INTO research_analytics_keywords (label, pattern, color, sort_order) VALUES
('AI / LLM',            'ai|llm|gpt|rag|mcp|ローカルllm',                                   '#6366f1', 1),
('React / TS',          'react|typescript|tailwind|next|frontend',                          '#0ea5e9', 2),
('Rust / Go',           'rust|axum|tokio|go\s|wasm|tauri',                                 '#f59e0b', 3),
('Kubernetes / Cloud',  'kubernetes|k8s|terraform|aws|docker|ebpf|opentelemetry',           '#10b981', 4),
('Security / SBOM',     'sbom|security|セキュリティ|脆弱性|oauth|passkey|パスキー|vlan',    '#ec4899', 5);

-- 用語辞書（config.js の IT_DICTIONARY から13語）
INSERT OR IGNORE INTO research_glossary_terms (term, category, summary, detail) VALUES
('ローカルLLM', 'AI / ML', '端末やローカル環境で直接実行する軽量な大規模言語モデル。', 'プライバシー保護やAPI通信コストゼロ化に優れ、OllamaやTauri環境のネイティブアプリで急普及中。'),
('Tauri', 'デスクトップ / Rust', 'Web技術(HTML/JS)とRustを用いて超軽量デスクトップアプリを構築するフレームワーク。', 'Electronに比べてメモリ消費が極めて少なく、高速なシステムAPIアクセスを提供。'),
('Rust', '言語', 'メモリ安全性とC/C++並みの超高速な実行速度を両立したシステムプログラミング言語。', 'ガベージコレクションなしでコンパイル時にメモリ安全性を保証。'),
('Kubernetes', 'Cloud / DevOps', 'コンテナ化されたアプリケーションの自動デプロイ・スケール管理ツール。', '通称k8s。クラウドネイティブインフラの業界標準。'),
('SBOM', 'セキュリティ', 'Software Bill of Materials (ソフトウェア部品表)。', '使用ライブラリや依存関係を明細化した構成リスト。サプライチェーンセキュリティに必須。'),
('VLAN', 'ネットワーク', 'Virtual Local Area Network (仮想LAN)。', 'スイッチ内でネットワークを論理的に分割し、セキュリティと帯域効率を高める技術。'),
('Subnet', 'ネットワーク', 'サブネット (ネットワーク分割単位)。', 'IPアドレス空間を細分化し、ブロードキャストドメインを最適化する手法。'),
('React', 'フロントエンド', 'UIコンポーネント指向のJavaScriptライブラリ。', '仮想DOM（Virtual DOM）と宣言的UI記述により効率的な開発を可能に。'),
('生成AI', 'AI / ML', 'テキスト・画像・コードなどを新しく生成できるAI技術。', '大規模言語モデル（LLM）や拡散モデルを基盤に、要約・翻訳・開発支援など幅広く活用されています。'),
('LLM', 'AI / ML', 'Large Language Model（大規模言語モデル）。', '膨大なテキストデータで学習し、文章生成・推論・要約・コード生成を行うAIモデルです。'),
('RAG', 'AI / ML', 'Retrieval-Augmented Generation（検索拡張生成）。', '外部データベースや社内文書を検索してLLMの回答根拠に組み込み、ハルシネーションを抑える手法です。'),
('MCP', 'AI / ML', 'Model Context Protocol（AIモデルと外部ツール接続の標準規格）。', 'LLMアプリケーションからデータベース・API・ローカルツールを安全に呼び出すための共通プロトコルです。'),
('Docker', 'Cloud / DevOps', 'コンテナ技術を用いてアプリの実行環境をパッケージ化するツール。', '開発環境と本番環境の差異をなくし、再現性の高いデプロイを実現します。');

-- 別名
INSERT OR IGNORE INTO research_glossary_aliases (term_id, alias)
SELECT term_id, 'k8s'              FROM research_glossary_terms WHERE term = 'Kubernetes';
INSERT OR IGNORE INTO research_glossary_aliases (term_id, alias)
SELECT term_id, 'サブネット'        FROM research_glossary_terms WHERE term = 'Subnet';
INSERT OR IGNORE INTO research_glossary_aliases (term_id, alias)
SELECT term_id, 'Generative AI'    FROM research_glossary_terms WHERE term = '生成AI';
