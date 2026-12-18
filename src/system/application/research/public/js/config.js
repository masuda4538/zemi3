// --- TAURI RUST COMMAND CONFIGURATION (APIキーは .env で管理) ---
const API_CONFIG = {
    TAURI_CMD_NEWS: "fetch_news",
    TAURI_CMD_AI_SUMMARY: "fetch_ai_summary",
    TAURI_CMD_OPEN_URL: "open_external_url"
};

// --- CATEGORY IMAGES & TECH ILLUSTRATIONS ---
const CATEGORY_IMAGES = {
    "AI/LLM": "c146cc35.jpeg",
    "フロントエンド": "e6efd90f.jpeg",
    "バックエンド": "fb4a78b1.jpeg",
    "Cloud/DevOps": "5554af5c.jpeg"
};

const CATEGORIES = [
    "すべて",
    "AI/LLM",
    "フロントエンド",
    "バックエンド",
    "Cloud/DevOps",
    "セキュリティ",
    "データベース",
    "ネットワーク",
    "モバイル",
    "開発ツール/OSS",
    "アーキテクチャ"
];

// --- GLOSSARY FEATURE CONFIG ---
const GLOSSARY_CONFIG = {
    // true: 拡充辞書 + 安全な1パス置換 + タイトル対象化 + キーワードチップ表示
    // false: 従来仕様（基本8語・概要のみ・チップ非表示）に戻す
    ENHANCED_MODE: true
};

const CORE_GLOSSARY_TERMS = [
    "ローカルLLM", "Tauri", "Rust", "Kubernetes", "SBOM", "VLAN", "Subnet", "React"
];

// --- IT GLOSSARY DATABASE ---
const IT_DICTIONARY = {
    // 従来の基本8語
    "ローカルLLM": { category: "AI / ML", summary: "端末やローカル環境で直接実行する軽量な大規模言語モデル。", detail: "プライバシー保護やAPI通信コストゼロ化に優れ、OllamaやTauri環境のネイティブアプリで急普及中。" },
    "Tauri": { category: "デスクトップ / Rust", summary: "Web技術(HTML/JS)とRustを用いて超軽量デスクトップアプリを構築するフレームワーク。", detail: "Electronに比べてメモリ消費が極めて少なく、高速なシステムAPIアクセスを提供。" },
    "Rust": { category: "言語", summary: "メモリ安全性とC/C++並みの超高速な実行速度を両立したシステムプログラミング言語。", detail: "ガベージコレクションなしでコンパイル時にメモリ安全性を保証。" },
    "Kubernetes": { category: "Cloud / DevOps", aliases: ["k8s"], summary: "コンテナ化されたアプリケーションの自動デプロイ・スケール管理ツール。", detail: "通称k8s。クラウドネイティブインフラの業界標準。" },
    "SBOM": { category: "セキュリティ", summary: "Software Bill of Materials (ソフトウェア部品表)。", detail: "使用ライブラリや依存関係を明細化した構成リスト。サプライチェーンセキュリティに必須。" },
    "VLAN": { category: "ネットワーク", summary: "Virtual Local Area Network (仮想LAN)。", detail: "スイッチ内でネットワークを論理的に分割し、セキュリティと帯域効率を高める技術。" },
    "Subnet": { category: "ネットワーク", aliases: ["サブネット"], summary: "サブネット (ネットワーク分割単位)。", detail: "IPアドレス空間を細分化し、ブロードキャストドメインを最適化する手法。" },
    "React": { category: "フロントエンド", summary: "UIコンポーネント指向のJavaScriptライブラリ。", detail: "仮想DOM（Virtual DOM）と宣言的UI記述により効率的な開発を可能に。" },

    // AI / LLM
    "生成AI": { category: "AI / ML", aliases: ["Generative AI"], summary: "テキスト・画像・コードなどを新しく生成できるAI技術。", detail: "大規模言語モデル（LLM）や拡散モデルを基盤に、要約・翻訳・開発支援など幅広く活用されています。" },
    "LLM": { category: "AI / ML", summary: "Large Language Model（大規模言語モデル）。", detail: "膨大なテキストデータで学習し、文章生成・推論・要約・コード生成を行うAIモデルです。" },
    "AI": { category: "AI / ML", aliases: ["人工知能"], summary: "Artificial Intelligence（人工知能）。", detail: "機械学習や深層学習を用いて、認識・推論・生成などの知的処理を自動化する技術領域です。" },
    "OpenAI": { category: "AI / ML", summary: "GPTシリーズなどを開発する主要なAI研究・提供企業。", detail: "ChatGPTや各種APIを通じて生成AIの普及を牽引しています。" },
    "GPT": { category: "AI / ML", summary: "Generative Pre-trained Transformer系の言語モデル群。", detail: "対話・コード生成・マルチモーダル処理などに利用される代表的なLLMアーキテクチャです。" },
    "Gemini": { category: "AI / ML", summary: "Googleが開発するマルチモーダルAIモデルファミリー。", detail: "テキスト・画像・音声・コードなどを統合的に扱える次世代モデル群です。" },
    "Claude": { category: "AI / ML", summary: "Anthropicが開発する安全性と長文理解に強みを持つLLM。", detail: "コーディング支援やドキュメント分析などで広く利用されています。" },
    "RAG": { category: "AI / ML", summary: "Retrieval-Augmented Generation（検索拡張生成）。", detail: "外部データベースや社内文書を検索してLLMの回答根拠に組み込み、ハルシネーションを抑える手法です。" },
    "MCP": { category: "AI / ML", summary: "Model Context Protocol（AIモデルと外部ツール接続の標準規格）。", detail: "LLMアプリケーションからデータベース・API・ローカルツールを安全に呼び出すための共通プロトコルです。" },
    "機械学習": { category: "AI / ML", aliases: ["Machine Learning"], summary: "データからパターンを学習し予測や分類を行う技術。", detail: "ルールを明示的に書かずに精度を高めるAIの中核手法です。" },

    // Cloud / DevOps
    "クラウド": { category: "Cloud / DevOps", aliases: ["Cloud"], summary: "インターネット経由で計算資源やストレージを利用する形態。", detail: "AWS・GCP・Azureなどを活用し、初期投資を抑えて柔軟にスケールできます。" },
    "Docker": { category: "Cloud / DevOps", summary: "コンテナ技術を用いてアプリの実行環境をパッケージ化するツール。", detail: "開発環境と本番環境の差異をなくし、再現性の高いデプロイを実現します。" },
    "コンテナ": { category: "Cloud / DevOps", aliases: ["Container"], summary: "OSカーネルを共有しつつアプリと依存関係を隔離して動かす軽量仮想化技術。", detail: "仮想マシンより起動が速く、Kubernetes等でのマイクロサービス運用に適しています。" },
    "AWS": { category: "Cloud / DevOps", summary: "Amazon Web Services（世界最大規模のクラウドプラットフォーム）。", detail: "EC2・S3・Lambdaなど200以上のマネージドサービスを提供しています。" },
    "GCP": { category: "Cloud / DevOps", aliases: ["Google Cloud"], summary: "Google Cloud Platform（Googleが提供するクラウド基盤）。", detail: "BigQueryやKubernetes（GKE）、Vertex AIなどデータ・AI基盤に強みを持ちます。" },
    "Azure": { category: "Cloud / DevOps", summary: "Microsoftが提供するエンタープライズ向けクラウドプラットフォーム。", detail: "Windows/Active Directory連携やAzure OpenAI Serviceなどで広く採用されています。" },
    "Terraform": { category: "Cloud / DevOps", summary: "インフラ構成をコードで管理（IaC）するツール。", detail: "クラウド環境の作成・変更・破棄を宣言的な設定ファイルで再現可能にします。" },
    "CI/CD": { category: "Cloud / DevOps", summary: "継続的インテグレーション／継続的デリバリーの自動化パイプライン。", detail: "コード変更のたびにテスト・ビルド・デプロイを自動実行し開発速度と品質を高めます。" },

    // セキュリティ
    "セキュリティ": { category: "セキュリティ", aliases: ["Security", "サイバーセキュリティ"], summary: "システム・データ・ネットワークを脅威から守る対策全般。", detail: "認証強化、脆弱性管理、暗号化、監視など多層防御のアプローチが基本です。" },
    "ゼロトラスト": { category: "セキュリティ", aliases: ["Zero Trust"], summary: "「何も信用しない」を前提に全アクセスを毎回検証するセキュリティモデル。", detail: "社内ネットワークであっても境界防御に頼らず、端末・ユーザー・通信を都度認証します。" },
    "脆弱性": { category: "セキュリティ", aliases: ["Vulnerability"], summary: "ソフトウェアや設定に潜むセキュリティ上の欠陥。", detail: "放置すると不正侵入や情報漏えいに悪用されるため、迅速なパッチ適用が必要です。" },
    "CVE": { category: "セキュリティ", summary: "Common Vulnerabilities and Exposures（共通脆弱性識別子）。", detail: "公開された脆弱性に付与される世界共通のID番号（例: CVE-2024-xxxx）です。" },
    "ランサムウェア": { category: "セキュリティ", aliases: ["Ransomware"], summary: "端末やサーバーのデータを暗号化し身代金を要求するマルウェア。", detail: "近年はデータの窃取と公開を盾にした二重恐喝型が急増しています。" },
    "パスキー": { category: "セキュリティ", aliases: ["Passkey"], summary: "パスワード不要で生体認証や端末鍵を使う次世代認証方式。", detail: "フィッシング耐性が高く、FIDO2/WebAuthn標準に基づいています。" },
    "OAuth": { category: "セキュリティ", summary: "パスワードを渡さずにAPIアクセス権限を委譲する認可プロトコル。", detail: "外部サービス連携（SNSログイン等）の業界標準として利用されます。" },
    "サイバー攻撃": { category: "セキュリティ", aliases: ["Cyberattack"], summary: "システムやネットワークの破壊・情報窃取を狙う悪意ある攻撃。", detail: "DDoS、フィッシング、サプライチェーン攻撃など手口が多様化しています。" },

    // Web / 言語 / アーキテクチャ
    "API": { category: "設計 / 連携", summary: "Application Programming Interface（ソフトウェア同士の接続窓口）。", detail: "RESTやGraphQL、gRPCなどを通じて外部サービスやバックエンドとデータをやり取りします。" },
    "TypeScript": { category: "フロントエンド", summary: "静的型付けを備えたJavaScriptのスーパーセット言語。", detail: "コンパイル時の型チェックにより大規模フロントエンド・Node.js開発のバグを大幅に減らせます。" },
    "JavaScript": { category: "フロントエンド", summary: "Webブラウザやサーバー（Node.js等）で動作する標準プログラミング言語。", detail: "動的UI制御からSPA、バックエンドAPIまで幅広く使われています。" },
    "Next.js": { category: "フロントエンド", summary: "ReactベースのフルスタックWebフレームワーク。", detail: "SSR（サーバーサイドレンダリング）やApp Router、静的サイト生成を標準サポートします。" },
    "Tailwind CSS": { category: "フロントエンド", summary: "ユーティリティクラスを組み合わせてUIを構築するCSSフレームワーク。", detail: "高速なプロトタイピングと一貫したデザインシステム構築に強みがあります。" },
    "WebAssembly": { category: "フロントエンド", aliases: ["Wasm"], summary: "ブラウザ上でネイティブに近い速度で実行できるバイナリ形式。", detail: "RustやC++などのコードをWebアプリへ組み込む際に活用されます。" },
    "Python": { category: "言語 / AI", summary: "可読性が高くAI・データ分析・Web開発で広く使われるプログラミング言語。", detail: "PyTorchやFastAPIなど豊富なエコシステムを持ちます。" },
    "Go言語": { category: "バックエンド", aliases: ["Golang"], summary: "Googleが開発したシンプルで高速・並行処理に強い言語。", detail: "DockerやKubernetesなどクラウドネイティブ基盤の多くがGoで書かれています。" },
    "Node.js": { category: "バックエンド", summary: "Chrome V8エンジン上で動作するサーバーサイドJavaScriptランタイム。", detail: "イベント駆動・ノンブロッキングI/OによりAPIサーバーや開発ツールに広く使われます。" },
    "GraphQL": { category: "バックエンド", summary: "クライアントが必要なデータ構造を指定して取得できるAPIクエリ言語。", detail: "過剰取得（オーバーフェッチ）を防ぎフロントエンド開発を効率化します。" },
    "マイクロサービス": { category: "アーキテクチャ", aliases: ["Microservices"], summary: "システムを小さな独立したサービス群に分割して構築する設計手法。", detail: "機能単位での独立デプロイやスケールがしやすい一方、分散監視や運用設計が重要になります。" },

    // データ / ネットワーク / 開発基盤 / ハードウェア
    "データベース": { category: "データベース", aliases: ["Database", "DB"], summary: "データを構造化して保存・検索・更新するためのシステム。", detail: "RDB（PostgreSQL/MySQL）やNoSQL（Redis/MongoDB）など用途に応じて使い分けます。" },
    "PostgreSQL": { category: "データベース", summary: "高機能で拡張性に優れたオープンソースのリレーショナルデータベース。", detail: "JSONサポートやpgvectorによるベクトル検索などモダンな機能も充実しています。" },
    "SQL": { category: "データベース", summary: "リレーショナルデータベースを操作するための標準問い合わせ言語。", detail: "データの抽出（SELECT）・更新・テーブル定義などを記述します。" },
    "Redis": { category: "データベース", summary: "インメモリ型の高速Key-Valueデータストア。", detail: "キャッシュ、セッション管理、メッセージキュー用途で広く利用されています。" },
    "DNS": { category: "ネットワーク", summary: "Domain Name System（ドメイン名とIPアドレスを対応付ける仕組み）。", detail: "Webアクセス時の名前解決を担うインターネットの基本インフラです。" },
    "VPN": { category: "ネットワーク", summary: "Virtual Private Network（暗号化された仮想専用通信網）。", detail: "公衆回線上に安全な通信トンネルを張りリモートアクセスや拠点間接続に利用します。" },
    "GitHub": { category: "開発ツール / OSS", summary: "Gitを用いたソースコード管理・CI/CD・協働開発プラットフォーム。", detail: "Pull RequestやGitHub Actionsを通じたモダン開発の中心基盤です。" },
    "Linux": { category: "開発ツール / OSS", summary: "サーバー・クラウド・組み込みで広く使われるオープンソースOSカーネル。", detail: "コンテナやクラウド基盤のほとんどがLinux上で稼働しています。" },
    "オープンソース": { category: "開発ツール / OSS", aliases: ["OSS", "Open Source"], summary: "ソースコードが公開され、誰でも利用・改変・再配布できるソフトウェア。", detail: "透明性とコミュニティ開発により技術革新を支えています。" },
    "GPU": { category: "ハードウェア", summary: "Graphics Processing Unit（並列演算に特化したプロセッサ）。", detail: "画像処理だけでなく、ディープラーニングや生成AIの学習・推論基盤として不可欠です。" },
    "半導体": { category: "ハードウェア", aliases: ["Semiconductor"], summary: "CPU・GPU・メモリなどの電子部品の基盤となる材料・デバイス総称。", detail: "AI計算需要の急増に伴い微細化や先端パッケージング競争が激化しています。" }
};
