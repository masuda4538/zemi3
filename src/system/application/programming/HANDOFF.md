# CodeLab（プログラム学習アプリ）完全引き継ぎ仕様書（HANDOFF.md）

---

## 1. プロジェクト概要・基本方針

- **システム名称:** コードラボ（CodeLab）— プログラミング学習 AI誤り分析アシスタント
- **位置づけ:** チーム開発リポジトリ `zemi3`（Tauri v2 / Windows 10・11 / 6名開発）に組み込まれる複数アプリの1つ（`src/system/application/programming/`）
- **対象ユーザー:** 小学校高学年〜中高生、およびプログラミング初学者の大学・専門学校生・社会人（PC教室および自宅PC）
- **コア体験:** 「自由創作（マルチファイル対応）」と「課題演習（白紙から書く問題）」の2モードを軸に、ローカルAIによる3段階ヒント・両コード参照エラー分析、2段階自動採点、ふりがな付き辞書・既習言語構文比較、学習記録（カルテ・実績）の蓄積を提供する。
- **基本方針:**
  - **やさしい表現の徹底:** UI文言およびAIの解説では専門用語（キャスト、IPC、サンドボックス、コンソール等）を避け、初学者に伝わる日本語にかみ砕く。
  - **初期対応言語:** 実行・採点対象は **Python のみ**。他言語（Java / JavaScript / C言語）は静的な構文比較・辞書表示のみとし、実行・コンパイルは行わない。
  - **AI推論のローカル完結:** OpenAI 等の外部 AI API は使用せず、端末内ローカル推論で無料・オフライン動作を実現する。AI未導入・障害時でもコード編集・Python実行・機械的テスト・ローカル保存を止めない。
  - **データ保存の切り分け:** 編集中のコード本文・自由創作ファイル群は端末内ローカル保存のみ。クラウド同期（ログイン時）は得点・合否・エラー種別・実績などのメタデータのみ送信する。
  - **2段階配布設計:** 初期インストーラーから大容量AIモデルを分離して **約50MB〜100MB** に抑え、AIモデル（1.0GB〜3.0GB想定）は初回起動時またはバックグラウンドでオンデマンド取得する方針。
  - **文字コード統一:** すべてのソースファイル・保存データ・Python標準入出力は **UTF-8** で統一する（Shift-JIS 保存による文字化け防止）。

---

## 2. `zemi3` 共通基盤の絶対制約・開発ルール（厳守）

他メンバーのアプリやリポジトリ全体のビルドを壊さないため、以下を例外なく守ること。

1. **Tauri 本体ファイルを重複させない**
   - `programming/` 配下に `src-tauri/`、`tauri.conf.json`、`Cargo.toml`、`rust_app/` を作成しない。
   - `tauri::Builder` や `fn run()` を書かない（`zemi3/src-tauri/` 本体側のみに存在する）。
2. **Rust コマンドの窓口と登録規約**
   - 窓口は **`programming/rust/main.rs`**（ファイル名と場所は絶対に変更不可）。本体側の `src-tauri/build.rs` が自動検出してビルドに組み込む。
   - 実装は `programming/rust/` 内にモジュール分割（`executor.rs`, `workspace.rs`, `ai.rs` 等）し、`main.rs` に `mod 〇〇;` および `use 〇〇::*;` を記述したうえで、ファイル末尾の `crate::commands![ ... ]` に**コマンド関数名のみ**を列挙する（`module::fn_name` 形式は不可）。
   - `AppHandle` や `Window` を引数に取るコマンドには必ずジェネリクス `<R: tauri::Runtime>` を付与する（例: `pub fn save<R: tauri::Runtime>(app: tauri::AppHandle<R>, ...) -> Result<..., String>`）。未付与だと `CommandArg` トレイト境界エラーになる。
   - Rust 側のスネークケース引数（例: `project_name`）は、JS 側からはキャメルケース（例: `projectName`）で渡す。
3. **フロントエンドからの呼び出し・共通連携**
   - `window.__TAURI__` を直接各所で呼ばず、`js/state.js` の `invokeRust(cmd, args)` を経由する（`window.app.invoke` を最優先使用し、単独起動フォールバックとして `window.__TAURI__?.core?.invoke` を参照）。
   - 実績解除は `achievements.js` および共通基盤の `app.unlock(...)` と連携する。
   - 依存クレートを追加する場合は共有ファイル `zemi3/src-tauri/Cargo.toml` へ追記する（現在の必要クレート：`serde`, `serde_json`, `tokio (full)`, `regex`, `reqwest (json)`）。
4. **IDE・Git 運用上の注意**
   - VS Code の `rust-analyzer.linkedProjects` は本体側 `./src-tauri/Cargo.toml` を指すこと（過去の `rust_app/Cargo.toml` 参照が残っていると `os error 267` で失敗する）。
   - Rust にコンパイルエラーがあると全員の `npm run tauri dev` が起動不能になるため、push 前に必ず `zemi3` ルートで `npm run tauri dev` の起動確認を行うこと。
   - チーム共有リポジトリに本ファイルをコミットしたくない場合は `.gitignore` に追記して管理すること。

---

## 3. システムアーキテクチャとAPI構成

| 構成要素 | 責務 | 技術・方針（目標 / 現行） | 想定サイズ目安 |
| :--- | :--- | :--- | :--- |
| デスクトップUI | コード編集（マルチファイル・行番号）、課題選択・表示、出力/差分/AI分析、辞書・構文比較、学習履歴、レイアウト設定 | 目標: Tauri v2 / React / TS<br>現行: Tauri v2 / バニラHTML・CSS・JS（10分割）+ Tailwind CSS + Lucide | 約 20MB〜50MB（Rust本体込み・OS標準WebView利用） |
| アプリバックエンド | Python実行・CWD制御・タイムアウト・Traceback解析、プロジェクトローカル保存、ローカルAI連携 | Rust（`programming/rust/`） | 上記に含む |
| Python実行環境 | ユーザーコード、別ファイル `import`、課題テスト実行 | 目標: 同梱 Embeddable Python<br>現行: PATH上の `python` / `py`（UTF-8環境変数指定） | 約 30MB〜60MB |
| ローカルAI | エラー翻訳、3段階ヒント、両コード参照エラー解析、コード妥当性評価 | 目標: 1.5B〜3B量子化モデル（GGUF）のオンデマンド取得＋`llama.cpp`/Candle推論<br>現行: ローカル **Ollama**（`http://127.0.0.1:11434`）＋ **`gemma3:4b`** | 約 1.0GB〜3.0GB |
| クラウドAPI / DB | アカウント認証、学習履歴・成績・エラー種別・実績の同期（コード本文は非送信） | HTTPS REST API / BaaS（Firebase Firestore または Supabase 候補）※未実装 | サーバー側管理 |

### API の2分類
- **内部API（PC内完結・オフライン稼働・無料）:** Tauri IPC（`app.invoke`）、ローカルAI推論（現行 Ollama ローカル HTTP / 将来 `llama-cpp-rs` 等）、`tokio::process::Command`（＋将来 Windows Job Objects）、ローカルファイル I/O（`app_data_dir`）。
- **外部API（クラウド同期のみ・未実装）:** `POST /api/auth/login`, `POST /api/records/sync`, `GET /api/tasks`, `POST /api/achievements` 等。

---

## 4. フロントエンド詳細設計（現行実装ベース）

### 4.1 ファイル構成と読み込み順（`src/system/application/programming/`）
`index.html` 内のインライン `onclick="..."` 互換のため、非モジュール `<script>` として**以下の順序を厳守**して読み込む。

- `index.html` / `style.css` / `achievements.js`
- `js/`（10ファイル分割）：
  1. `js/data.js`: 課題一覧（`tasks`）、多言語構文辞書データ、初期プロジェクトデータ（`projectsData`、例: `janken_game`）、6ステップツアー定義
  2. `js/state.js`: 共有状態変数、`invokeRust()`、`escapeHtml()`、`formatHintMarkdown()`、`resetLastRunState()`、`appendHistoryRow()`
  3. `js/settings.js`: テーマ切替（ライト/ダーク）、こども/大人表示モード、行番号表示、文字サイズ（12px〜18px）、3種レイアウトプリセット＋個別配置＋リアルタイムプレビュー、設定リセット、右パネル開閉
  4. `js/dictionary.js`: 多言語構文辞書カード描画、キーワード検索、お気に入りフィルタ、カテゴリ絞り込み（`all` / `io` / `types` / `syntax`）、言語タブ切替、スニペット挿入
  5. `js/tasks.js`: 課題一覧のカテゴリ（`all` / `output` / `calc` / `branch` / `loop`）・難易度（`all` / `easy` / `medium` / `hard`）フィルタ、カード描画、「前回のつづきから再開」カード、課題選択（`selectTask`）
  6. `js/projects.js`: 自由制作プロジェクトカード一覧、起動時ディスク読込（`loadProjectsFromDisk`）、新規プロジェクト作成/削除、ファイルツリー描画、ファイル切替、500msデバウンス自動保存（`scheduleProjectFileSave`）
  7. `js/ai.js`: Ollama 稼働ステータス監視バッジ（🟢/🟡/🔴・クリックで再確認）、3段階 AI ヒント要求（エラー分析 / 出力差分分析）、AI生成元バッジ表示
  8. `js/runner.js`: Python 実行（課題採点 / 自由制作プロジェクト実行）、コンソールタブ切替（出力結果 / Diff / AIエラー分析）、Traceback パース・エラージャンプボタン生成、400msデバウンス随時構文チェック（`scheduleSyntaxCheck`）、コード整形
  9. `js/tour.js`: 初回ガイドツアー（6ステップ）のハイライト・ステップ制御
  10. `js/main.js`: `switchView()` による6ビュー画面遷移、`Esc` キー復帰、エディタイベント（`Tab` で半角4スペース挿入＋構文チェック連動）、起動時初期化

### 4.2 主要な共有状態変数（`js/state.js`）
- モード・選択状態: `isKidMode`, `isDetailOpen`, `activeMode`（`'task'` / `'free'`）, `currentProjectKey`, `currentFileKey`, `lastWorkedTaskId`, `currentSelectedLang`
- コード・履歴: `userTaskCodes`（課題IDごとの編集中コード）, `navigationHistoryStack`（辞書からのスマート復帰用）
- AIヒント状態: `currentAiHintLevel`（`1`〜`3`）, `aiHintFetchedForCurrentRun`, `aiRequestToken`（非同期レース対策トークン）
- 直近実行結果 `lastRunState`:
  ```javascript
  {
    code: '', output: '', expected: '', passed: false, error: '',
    callerFile: '', callerLine: null, errorFile: '', errorCode: '', errorLine: null
  }
  ```
- 設定状態: `editorPreferences`（`showLineNumbers`, `fontSize`）, `layoutConfig`（`taskPos`, `aiPos`, `dictPos`）
- `localStorage` キー例: `codelab_task_codes`, `codelab_last_task` 等（※白紙起動テスト時は `localStorage.removeItem('codelab_task_codes')` で初期化すること）

### 4.3 画面骨格・6ビュー・UI/UXルール
- **骨格:** 固定トップヘッダー ＋ 開閉式左サイドバー（`Ctrl+B`） ＋ メイン領域（6つのフルページビュー） ＋ 右側スライドインサポートパネル（現在のお題・AIアドバイス・ピックアップ辞書）。
- **モーダル完全撤廃:** 「課題一覧」「学習履歴・カルテ」等はポップアップにせず通常のフルページビューとして切り替える（削除確認等の安全ロックを除く）。
- **6つのフルページビュー:**
  1. `view-tasks-container`（課題演習一覧）
  2. `view-projects-container`（自由制作プロジェクト一覧）
  3. `view-dict-container`（構文辞書）
  4. `view-editor-container`（エディタ画面：課題バナー or プロジェクトパンくず＋エディタ＋下部コンソール）
  5. `view-history-container`（学習履歴・カルテ）
  6. `view-settings-container`（設定：表示モード［こども/大人］、テーマ、行番号、文字サイズ、レイアウトカスタマイズ3プリセット［`standard` / `inline` / `separated`］＋リアルタイムプレビュー、ツアー再起動、初期設定リセット）
- **モード別UI出し分け（対称2ステップ遷移）:**
  - **課題演習:** メニュー ➔ 課題カード選択 ➔ 課題エディタ（単一問題集中。左ファイルツリーおよびヘッダー「ファイル」ボタンは**非表示**。初回選択時は必ず**白紙** `userTaskCodes[taskId] ?? ''` で開始）。
  - **自由制作:** メニュー ➔ プロジェクトカード選択 ➔ 自由制作エディタ（選択フォルダのファイルツリー、パンくず「← プロジェクト一覧へ」、ヘッダー「ファイル」ボタンを表示）。
- **新規プロジェクト作成・削除のUX:**
  - 一覧先頭に点線枠「＋新規プロジェクト」カード。フォルダ名は半角英数字・`_`・`-` のみ許可、重複名拒否、作成時に初期 `main.py` を自動生成。
  - 各カード右上にホバー表示のゴミ箱アイコン（削除時は確認ダイアログで誤操作防止）。カードにはファイル数・最終更新日時・概要を表示。
- **辞書からのスマート復帰:** 課題エディタから辞書画面へ移動し「戻る」ボタンまたは `Esc` キーを押した場合、課題一覧に戻さず、直前の課題IDと入力途中のコードを復元して元のエディタへ戻す。
- **非同期応答のレース防止:** 問題・ファイル切替時は `codeEditor.value` 反映後にフィードバックリセットと構文チェックを行い、同時に `aiRequestToken` をインクリメントして、切替前に送信した古い AI 応答・構文チェック結果が画面を上書きしないように破棄する。

---

## 5. バックエンド（Rust）詳細設計・全14 IPCコマンド仕様

窓口 `programming/rust/main.rs` は `mod ai; mod executor; mod workspace;` および `use` を記述し、以下の **14コマンド** を `crate::commands![...]` に登録する。

### 5.1 コマンド一覧（引数名は JS 側で camelCase に変換して渡す）

| モジュール | コマンド名 | 引数（Rust定義） | 戻り値（Result の Ok 型） | 概要・実装詳細 |
| :--- | :--- | :--- | :--- | :--- |
| `main.rs` | `ping` | なし | `String` | 疎通確認用（`"プログラム学習の Rust が動いています"`） |
| `executor.rs` | `run_python_code` | `code: String` | `RunResult { output, error, success }` | 単発Pythonコード実行（`-c`）。5秒タイムアウト、UTF-8強制 |
| `executor.rs` | `run_project_file` | `project_dir: String, entry_file: String` | `RunResult { output, error, success }` | `project_dir` を `current_dir`（CWD）に設定して `entry_file` を実行（別ファイル `import` 対応）。`entry_file` の `..`/`/`/`\` を拒否 |
| `executor.rs` | `grade_task_code` | `code: String, expected_output: String` | `TaskGradeResult { passed, score, output, error }` | 現行簡易採点：改行正規化（`\r\n`→`\n`）＋前後空白トリムで完全一致なら `passed: true, score: 100`、不一致なら `0` |
| `executor.rs` | `check_python_syntax` | `code: String` | `SyntaxCheckResult { has_error, error_message }` | Python の `compile(code, '<string>', 'exec')` で構文エラーのみ検証 |
| `workspace.rs` | `list_projects` | `app: AppHandle<R>` | `Vec<ProjectEntry>`（名前・ファイルマップ等） | `app_data_dir/projects/` 配下の全プロジェクトと `.py` 内容を一括読込 |
| `workspace.rs` | `ensure_project_dir` | `app: AppHandle<R>, project_name: String` | `String`（フォルダ絶対パス） | プロジェクトフォルダが存在しなければ作成しパスを返却 |
| `workspace.rs` | `save_project_file` | `app: AppHandle<R>, project_name: String, file_name: String, content: String` | `()` | 単一 `.py` ファイルをローカル保存（パストラバーサル検証あり） |
| `workspace.rs` | `save_all_project_files` | `app: AppHandle<R>, project_name: String, files: HashMap<String, String>` | `String`（フォルダ絶対パス） | プロジェクト内全ファイルを一括保存し、実行用ディレクトリパスを返却 |
| `workspace.rs` | `read_project_file` | `app: AppHandle<R>, project_name: String, file_name: String` | `String` | 指定ファイルの内容を読込 |
| `workspace.rs` | `list_project_files` | `app: AppHandle<R>, project_name: String` | `Vec<String>` | プロジェクト内の `.py` ファイル名一覧をソートして返却 |
| `workspace.rs` | `delete_project_dir` | `app: AppHandle<R>, project_name: String` | `()` | プロジェクトフォルダごと削除 |
| `ai.rs` | `check_ai_status` | なし | `AiStatusResult { running, model_installed, model_name, message }` | `GET http://127.0.0.1:11434/api/tags`（2秒タイムアウト）で Ollama 起動と `gemma3:4b` 導入有無を判定 |
| `ai.rs` | `ask_ai_hint` | `user_code`, `task_prompt`, `hint_level: u8`, `error_message: Option<String>`, `is_kid_mode: Option<bool>`（※両コード参照拡張時は `caller_file`/`error_file`/`error_code` も連携） | `AiHintResult { hint, level, source, analysis_type }` | `POST http://127.0.0.1:11434/api/generate` で `gemma3:4b` に推論要求（`stream: false`）。失敗時はフォールバックヒントを返し `source: "fallback"` を明示 |

### 5.2 `executor.rs` の実行詳細
- 候補コマンド `["python", "py"]` を順に試行し、環境変数 `PYTHONIOENCODING=utf-8` および `PYTHONUTF8=1` を付与して起動。
- `tokio::time::timeout(Duration::from_secs(5), child.wait_with_output())` で5秒タイムアウト監視。
- `safe_join` 等で `..`・`/`・`\` を含む不正パスをすべて拒否する。

### 5.3 `ai.rs` のプロンプト・フォールバック詳細
- **行番号付きコード注入:** 受講者コードに ` 1 | ...` 形式の行番号を付与して LLM へ渡す。
- **分析タイプ自動分岐（`analysis_type`）:**
  - `error`（エラー文あり）: Lv.1「エラーの意味を1文で翻訳＋注目行のみ（答え禁止）」→ Lv.2「文法ルール・型の原因を2〜3文解説」→ Lv.3「何行目をどう直すか具体コード例」
  - `logic`（エラーなし・出力不一致）: Lv.1「見直すべき行・変数の着眼点（1〜2文、答え禁止）」→ Lv.2「期待出力とのズレの原因・考え方（2〜3文）」→ Lv.3「具体的な修正コード片」
- **トーン切替:** `is_kid_mode` が true なら「小学生〜中学生にもわかるやさしい日本語」、false なら「初学者向けに丁寧でわかりやすい日本語」。
- **オフライン・未起動時のフォールバック（`source: "fallback"`）:**
  - エラー時は `extract_error_line()` で行番号を抽出し、`IndentationError` / `SyntaxError` / `NameError` / `TypeError` / `ZeroDivisionError` / `IndexError` / `ValueError` / その他 に分岐して Lv.1〜Lv.3 の専用ヒントを生成。
  - 論理エラー時は課題内容に応じた汎用 Lv.1〜Lv.3 ヒントを生成。
  - ※ 初回モデルロードに時間がかかる環境では Ollama リクエストのタイムアウトを 20〜60秒程度に余裕を持たせること。

---

## 6. 機能仕様・採点・実行安全性・非機能要件（目標仕様）

### 6.1 2段階採点方式と合否・例外ルール
- **配点構成（100点満点・整数）:**
  1. **第1段階（機械的検証 80点）:**
     - **要件達成度（50点）:** 指定変数・構文の使用、基本出力条件など。チェック項目ごとの配点を課題定義に保持。
     - **実行結果（30点）:** 自動テストケースの成功数・重要度で算出。個別配点合計が必ず30点になるよう検証（配点未設定の課題は採点開始不可）。
  2. **第2段階（AI評価 20点）:**
     - **コード妥当性（20点）:** 読みやすさ、適切な構造、ロジックの妥当性、ハードコーディング（丸暗記出力）検知。評価理由を記録。
- **合否判定・フォールバック規則（厳守）:**
  - **合格条件（`isPassed: true`）:** `evaluationStatus == "completed"` **かつ** 合計 **80点以上** **かつ** 構文エラー・実行時エラー・タイムアウトが一切ないこと。
  - **判定の信頼性:** 合否はUI表示値ではなく、採点状態と実行状態から**バックエンド側で決定**する。
  - **部分点:** 一部テスト失敗時は成功分を付与し、失敗ケースの期待値と実際値（機密情報を含まない範囲）を Diff 表示する。
  - **エラー発生時:** 合格不可。機械的に採点できる項目のみ部分点を表示し、評価不能項目は0点と断定せず「未評価」と区別する。
  - **AI評価失敗時:** AI未導入・推論失敗時は採点を **`evaluationStatus: "incomplete"`（採点未完了）** とし、暫定点を合格確定として扱わない。再試行または第1段階結果のみ確認可能にする。
- **内部 `errorType`（6種固定）:**
  - `SyntaxError` / `RuntimeError` / `LogicError` / `Timeout` / `EnvironmentError` / `AIError`
  - UI表示用のやさしい日本語ラベルとは分離して管理し、アプリ障害（`EnvironmentError`/`AIError`）と学習者コードエラーを混同しない。

### 6.2 実行安全性・制限（初期基準案）
| 制限項目 | 基準値 | 制御・動作仕様 |
| :--- | :--- | :--- |
| 実行時間 | 最大 5秒（通常実行・各テスト） | 超過時は親プロセスだけでなく全子プロセス（プロセスツリー）を強制停止し `Timeout` 記録 |
| 出力サイズ | 標準出力＋標準エラー合計 **1 MiB** | 上限到達時はストリーム読取を打ち切りプロセス停止、上限到達メッセージを表示 |
| ファイルアクセス | 対象プロジェクト作業ディレクトリ内のみ | 他プロジェクト・アプリ設定・ユーザー個人ファイル・認証情報へのアクセス禁止 |
| ネットワーク | 初期版は外部通信原則禁止 | Python内の `import` 制限だけに頼らず OS レベルで制御検証 |
| リソース隔離 | メモリ・CPU・子プロセス数上限 | Windows Job Objects / AppContainer 等でメモリ枯渇やフォークボムを防止 |
| 手動停止操作 | 実行中に「停止」ボタンを常時提供 | 子プロセス含め即座に停止し UI 操作を復帰 |

### 6.3 マルチファイル・両コード参照エラー解析（Dual-Context Prompting）
- **CWD紐付け:** 実行時にプロジェクトフォルダを `current_dir` に設定し、`import helper` / `from utils import calc` 等を動作させる。
- **Traceback 解析:** 標準エラーから正規表現 `File "([^"]+)", line (\d+)` で呼び出し元（`callerFile`/`callerLine`）とエラー発生先（`errorFile`/`errorLine`）を抽出する。
- **両コード統合プロンプト:** 別ファイルでエラーが起きた場合、呼び出し元と呼び出し先の**両方のコード**を AI へ渡し、以下の双方の視点から修正案を提示させる：
  - **パターンA（呼び出された側を直す）:** 変数定義漏れ、関数の引数・戻り値の修正
  - **パターンB（呼び出し側を直す）:** 呼び出し時の引数の渡し方・関数名の見直し
- **ワンクリック・エラージャンプ:** コンソールおよび AI 提案に「👉 `rules.py` の 4行目を開く」「👉 `main.py` の 6行目を開く」ボタンを配置し、クリックでタブ切替・該当行選択＆ハイライトを行う。

### 6.4 ローカル AI 状態別動作マトリクスと構文比較方針
| 状態 | 画面表示・アプリ動作 |
| :--- | :--- |
| モデル未導入・オンライン | ダウンロード容量・進捗バーを表示して取得。キャンセル・中断再開・再試行対応 |
| モデル未導入・オフライン | 「AIモデル未導入（ダウンロード待ち）」を明示。編集・Python実行・機械的テスト・ローカル保存は継続 |
| モデル導入済み・オフライン | ローカルAIによるエラー分析・ヒントを通常通り利用可能。クラウド同期は保留キューへ積む |
| DL・読込失敗 | 原因概要（容量不足・通信断・SHA-256ハッシュ不一致等）、再試行ボタン、設定画面への導線を表示 |
| AI応答タイムアウト・異常終了 | 結果を未完了扱いとし再試行案内。AI非依存の基本機能は一切止めない |

- **マルチ言語モデル特性:** 単一の小型コードモデル（1.5B〜3B量子化想定）で Python / Java / JS / C系をカバーできるため、構文比較言語が増えてもモデル追加ダウンロードは不要。
- **構文比較の信頼性:** ハルシネーション防止のため、**人間がレビューした固定辞書データを最優先表示**し、AI解説は補足として明確に区別する。

### 6.5 非機能要件（NFR）
- **性能:** 通常コード実行はボタン押下から **1秒以内** に結果表示、AI応答は CPU 推論で **5〜10秒以内** 目標（処理中は分析中UI表示）、アプリ起動は **3秒以内** にメイン画面表示。
- **解像度:** 1366×768 以上で快適に操作可能。狭い画面ではパネル折りたたみでエディタとコンソールの視認領域を最優先確保。
- **状態表示の明確化:** 「AI利用可能／準備中／利用不可」「同期済み／同期待ち／同期失敗」「保存済み／保存中／保存失敗」を色とアイコンで区別する。

---

## 7. データ設計・DB構成・正規JSONスキーマ

### 7.1 ゲスト移行と同期ルール
- **ゲスト→ログイン移行:** ゲスト中の記録は端末内保持。ログイン時にローカル記録とクラウド記録の件数・対象期間を提示して統合確認ダイアログを表示し、一意ID（`recordId`）で重複登録を防ぎつつ上書き削除せずマージする。
- **同期ステータス（`sync_status` 3値）:**
  - `synced`: クラウド保存確認済み
  - `pending`: 未送信またはオフライン待機中（ローカルキュー保持。同期確認前に削除しない）
  - `failed`: 同期失敗（理由を記録し手動／自動再試行可能）
- **コードハッシュ:** 再提出判定等で必要な場合のみ、復元不可な SHA-256（`codeHash`）を送信する。

### 7.2 最新スリム化版 DB テーブル構成（6テーブル）
1. **`users`**: `user_id (PK)`
2. **`tasks`**: `task_id (PK)`, `task_link`（外部課題JSONパス。例: `/tasks/task_py_001.json`）
3. **`study_logs`**: `log_id (PK)`, `user_id (FK)`, `task_id (FK, 自由創作時はNULL許容)`, `executed_at`, `is_passed`, `score`, `error_type`, `details (JSON: エラー文・AI解説・採点内訳・callerFile/errorFile等)`, `sync_status (synced/pending/failed)`
4. **`achievements`**: `badge_id (PK)`, `name`, `description`, `icon_key`, `condition_type`
5. **`user_achievements`**: `id (PK)`, `user_id (FK)`, `badge_id (FK)`, `unlocked_at`, `sync_status`
6. **`dictionary_favorites`**: `favorite_id (PK)`, `user_id (FK)`, `keyword`, `language`, `created_at`

### 7.3 正規 JSON スキーマ例（ISO 8601 タイムゾーン付き日時）

#### ① 学習記録・エラーログ（マルチファイル拡張）
```json
{
  "recordId": "rec_01J9XYZ",
  "userId": "usr_12345",
  "timestamp": "2026-10-23T11:35:00+09:00",
  "language": "python",
  "errorType": "RuntimeError",
  "callerFile": "main.py",
  "callerLine": 6,
  "errorFile": "helper.py",
  "errorLine": 4,
  "expectedOutput": null,
  "actualOutput": "NameError: name 'bonus_rate' is not defined",
  "explanation": "helper.pyの4行目で未定義の変数 'bonus_rate' が使われています。main.pyからの引数渡し、またはhelper.pyでの変数定義を確認してください。",
  "codeHash": "sha256:example-hash",
  "isResolved": false,
  "syncStatus": "synced"
}
```

#### ② 課題採点結果
```json
{
  "taskId": "task_python_001",
  "evaluationStatus": "completed",
  "executionStatus": "completed",
  "isPassed": true,
  "score": 85,
  "evaluationBreakdown": {
    "requirement": 45,
    "executionResult": 30,
    "codeValidity": 10
  },
  "tests": {
    "passed": 6,
    "failed": 2,
    "total": 8
  },
  "feedback": "テスト結果を確認できました。コードの構造も見直してみましょう。",
  "evaluatedAt": "2026-10-23T11:35:00+09:00"
}
```

#### ③ 課題定義・自作シナリオ共通データ構造
```json
{
  "taskId": "task_python_001",
  "isCustomScenario": false,
  "title": "課題 01｜年齢を表示しよう",
  "difficulty": "beginner",
  "description": "変数 age に年齢を代入し、「年齢は10歳です」と表示してください。",
  "initialCode": "# ここにコードを書いてみよう\n",
  "requirements": [
    { "reqId": "req_1", "description": "変数 age を定義していること", "points": 25 },
    { "reqId": "req_2", "description": "print関数で出力していること", "points": 25 }
  ],
  "testCases": [
    { "caseId": "tc_1", "input": "", "expectedOutput": "年齢は10歳です\n", "points": 30, "isHidden": false }
  ],
  "limits": {
    "timeoutMs": 5000,
    "maxOutputBytes": 1048576
  }
}
```

#### ④ プロジェクトメタデータ（`project.json`）
```json
{
  "projectId": "proj_game_001",
  "projectName": "my_game_project",
  "entryFile": "main.py",
  "files": ["main.py", "helper.py", "utils.py"],
  "updatedAt": "2026-10-23T11:35:00+09:00"
}
```

---

## 8. 現行実装 vs 最終仕様のギャップ・優先順位・未確定事項

### 8.1 現行実装と目標仕様の差分（誤認防止用）
| 領域 | 現行実装（いま動いているもの） | 最終仕様（今後実装・移行するもの） |
| :--- | :--- | :--- |
| 自動採点 | `grade_task_code` は出力完全一致で 100点 / 0点 | 2段階採点（要件50＋テスト30＋AI20）、部分点、80点以上合格、AI失敗時 `incomplete` |
| Python実行 | PATH上の `python`/`py`、5秒タイムアウトのみ | 同梱 Embeddable Python、出力1MiB上限、手動停止ボタン、プロセスツリー強制停止、OS隔離（AC-10） |
| ローカルAI | ローカル Ollama + `gemma3:4b`（手動導入） | オンデマンドDL（進捗・中断再開・SHA-256検証）＋アプリ内蔵推論（`llama.cpp` 等）も検討 |
| 構文比較言語 | 現行UIは `Python / JS / C言語` | 仕様書上の初期候補は `Python` vs `Java / JavaScript`（統一要確認） |
| 学習履歴・実績 | UIテーブルへのメモリ追記（再起動で初期化） | ローカル永続化＋クラウドDB同期（`synced`/`pending`/`failed`）、ゲスト統合、`achievements.js` 連携 |
| 発展機能 | 未実装 | 自作シナリオ（カスタム課題）作成、他言語実行プラグイン追加、音声読み上げ・コードカード画像共有（検討案） |

### 8.2 実装フェーズ優先順位
1. **優先度1（コア基盤・安全性）:** Tauri構成、同梱Python実行・強制停止、出力制限、ローカル自動保存、CWD実行、OS実行隔離PoC
2. **優先度2（課題演習・機械的採点）:** 課題定義JSON読込、テストケース実行エンジン、部分点・合否判定、段階的ヒントUI
3. **優先度3（自由創作マルチファイル・辞書）:** ファイルツリー、タブ管理、Tracebackパーサー、エラージャンプ、辞書・構文比較
4. **優先度4（ローカルAI連携・学習支援）:** モデルオンデマンド取得、ローカル推論連携（両コード参照解析含む）、フォールバック
5. **優先度5（アカウント連携・継続利用）:** クラウド同期API、ゲスト記録統合、競合処理、実績・バッジ

### 8.3 実装着手前にチームで確定する項目（6項目）
1. **採点詳細ルーブリック:** 各課題のテスト配点、要件の静的/動的チェック方法、AI妥当性評価プロンプト
2. **実行隔離方式:** Windows での採用方式（Job Objects / AppContainer 等）、メモリ・CPU・プロセス・通信・ファイル制限詳細
3. **ローカルAIモデル選定:** モデル名、ライセンス、配布元、量子化形式、容量、必要メモリ、SHA-256検証・レジューム方式
4. **比較対象データ整備:** 比較対象言語の確定（Java/JS か JS/C か）、対象構文範囲、レビュー体制
5. **同期競合ルール:** 更新日時・バージョン番号管理、複数端末更新時のマージ・競合表示ルール
6. **動作環境・運用条件:** Windows 10/11 サポート範囲、推奨/最低スペック、クラウドAPI障害時方針

---

## 9. 受け入れ基準（AC-01〜AC-12）と回帰動作確認手順

### 9.1 受け入れ基準一覧
| ID | 検証対象 | 完了条件 |
| :--- | :--- | :--- |
| **AC-01** | Python実行 | 正常コードの標準出力を表示し、構文エラー・実行時エラーを区別表示できる |
| **AC-02** | 停止・タイムアウト | 無限ループ等を5秒後に自動停止でき、子プロセスが残らずUIが即座に操作可能に戻る |
| **AC-03** | 出力制限 | 大量出力を 1 MiB で打ち切り、アプリがフリーズしない |
| **AC-04** | 採点ロジック | テスト成否と部分点が一致し、配点合計100点、合格条件（完了・80点以上・無エラー）が仕様通り動く |
| **AC-05** | AIフォールバック | AI未導入・オフライン・読込失敗でも編集・Python実行・機械的テスト・ローカル保存を継続できる |
| **AC-06** | ローカル自動保存 | 編集後に端末内自動保存され、アプリ再起動後に直前のコード内容を正確に復元できる |
| **AC-07** | クラウド同期 | オフライン中の記録を回復後に再送し、重複登録せず、失敗時はユーザーに表示し再試行できる |
| **AC-08** | ゲスト移行 | ログイン時にゲスト記録を統合確認でき、重複登録や意図しない消失が発生しない |
| **AC-09** | 構文比較 | Pythonと選択済み既習言語のレビュー済み固定比較例を表示し、比較言語コードを実行しない |
| **AC-10** | **実行隔離（必須ゲート）** | 権限制限・ネットワーク制限・ファイルアクセス制限が検証コードで確実に機能する（**未完了はリリース不可**） |
| **AC-11** | マルチファイル実行 | 同一プロジェクト内の別ファイルを `import` して関数呼び出し・値取得が正常動作する |
| **AC-12** | 両コード参照エラー解析 | 呼び出し先エラー時、AIが両コードを参照し原因と双方の修正提案を提示、ワンクリックで該当行へジャンプできる |

### 9.2 変更後の最低限回帰テスト手順
1. **ビルド確認:** `zemi3` ルートで `npm run tauri dev` が Rust / フロントともにエラーなく起動すること。
2. **AIステータス確認:** 画面上の AI ステータスバッジが正しく表示されること（Ollama 起動＋`gemma3:4b` 導入済みなら 🟢、未起動なら 🔴 で簡易ヒントへフォールバックすること）。
3. **課題演習・白紙確認:** DevTools で `localStorage.removeItem('codelab_task_codes')` 実行後に課題を開き白紙であること。誤答で Diff 表示＋不合格、正答で合格になること。
4. **辞書スマート復帰:** 課題エディタでコード入力途中に辞書へ移動し、`Esc` または「戻る」で元の課題と入力途中コードが復元されること。
5. **両コード参照エラー分析（自由制作）:** `janken_game` で `main.py` から `rules.py` を呼び出し、`rules.py` 側に未定義変数エラーを発生させる → コンソールに連携エラーと「👉 `rules.py` の該当行を開く」ボタンが表示され、クリックでタブ切替＆該当行選択され、AIヒント（Lv.1〜Lv.3）で両ファイルを参照した解説が出ること。

---

## 10. 最新実装アップデート（2026年12月23日 反映済み）

上記ベース設計に対して、以下の主要機能・改善を実装済み。

### 10.1 多段階表示・文言 JSON 単一ソース化
- `locales/adult.json` / `locales/kid_high.json` / `locales/kid_low.json` + `js/i18n.js` + `rust/i18n.rs`（`get_locale_json` コマンド・`include_str!` 埋め込み）へ文言を一元化。
- **3 段階表示モード**（大人［既定］／こども・高学年［小4〜6］／こども・低学年［小1〜3］）と **ふりがな（ルビ）あり／なし** の個別切替に対応（AI プロンプト・辞書のカナ読み・全画面 UI 連動）。

### 10.2 学習コンテンツ・エディタ体験の拡充
- **演習課題 全 20 問**（`problems/task_python_001.json`〜`020.json`）：初級〜上級（出力・計算・条件分岐・`for`/`while`・リスト・`append`・`len`・`def`/`return`・`dict`）＋ **課題カードホバー時の問題文浮き出しプレビュー**。
- **多言語構文辞書 全 12 項目**（`print` / `input` / `str` / `int` / `if` / `for` / `while` / `def` / `len` / `list` / `random` / `dict`）：言語切替（Python / Java / JS / C言語）を辞書ページ内へ配置、サイド辞書は初期開＋矢印統一。
- **エディタ機能強化**：エラー行の赤ハイライト帯＆行番号マーク、`:` 後の自動インデント＆カッコ・クォート自動閉じ（ON/OFF可）、`Shift+Tab` 逆インデント、`Ctrl+/` 行コメント切替、**問題・ファイル別の Undo (`Ctrl+Z`) / Redo (`Ctrl+Y`) 最大 50 回記録**。
- **自由制作**：新規作成ボタンを 1 段目単独配置＋5 種テンプレート（空／あいさつ／計算クイズ／じゃんけん／おみくじ）から開始可能。

### 10.3 ローカル AI・履歴・ナビゲーション・設定
- **AI ストリーミング表示 ＆ 中断ガード**：`rust/ai.rs` で Ollama `stream: true`＋`ai-stream-chunk` イベント配信を実装。AI 実行中の別ページ移動時に警告モーダルを表示し、承認時は `cancel_ai_execution` コマンドで進行中 HTTP 通信を即座に切断・中断する。
- **学習履歴カレンダー（2 画面構成）**：ページいっぱいの月間カレンダー＋今日の日付ハイライト＋日付選択で別画面（戻る矢印付き）へ遷移し、当時の実行コード展開＆コピーに対応。
- **ナビゲーション ＆ フィードバック**：タッチパッド 2 本指横スワイプおよびヘッダー `◀`/`▶` ボタンによる最大 5 回履歴の戻る／進む、カード順次登場アニメーション、合格・満点時の紙吹雪＆ Web Audio API 効果音（ON/OFF 可）。
- **設定 6 タブ構成**：`表示・ことば` / `エディタ` / `レイアウト` / `キー設定`（全ショートカット＋全画面終了キーのカスタム記録） / `AI・ヒント` / `AIモデル`（`models/` フォルダ内 `.gguf` 限定表示）に加え、設定・自作課題・履歴の **JSON バックアップ書き出し／復元** に対応。
