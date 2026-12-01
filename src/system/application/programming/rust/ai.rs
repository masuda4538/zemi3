use serde::{Deserialize, Serialize};
use serde_json::json;
use std::time::Duration;

const OLLAMA_BASE_URL: &str = "http://127.0.0.1:11434";
const MODEL_NAME: &str = "gemma3:4b";

#[derive(Serialize)]
pub struct AiHintResult {
    pub hint: String,
    pub level: u8,
    pub source: String,        // "ollama" または "fallback"
    pub analysis_type: String, // "cross_file_error" / "error" / "logic"
}

#[derive(Serialize)]
pub struct AiStatusResult {
    pub running: bool,
    pub model_installed: bool,
    pub model_name: String,
    pub message: String,
}

#[derive(Deserialize)]
struct OllamaResp {
    response: Option<String>,
}

#[derive(Deserialize)]
struct OllamaTagsResp {
    models: Option<Vec<OllamaModelInfo>>,
}

#[derive(Deserialize)]
struct OllamaModelInfo {
    name: String,
}

#[tauri::command]
pub async fn check_ai_status() -> Result<AiStatusResult, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|e| e.to_string())?;

    let url = format!("{}/api/tags", OLLAMA_BASE_URL);
    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => {
            let model_installed = match resp.json::<OllamaTagsResp>().await {
                Ok(data) => data
                    .models
                    .unwrap_or_default()
                    .iter()
                    .any(|m| m.name == MODEL_NAME || m.name.starts_with(MODEL_NAME)),
                Err(_) => false,
            };

            if model_installed {
                Ok(AiStatusResult {
                    running: true,
                    model_installed: true,
                    model_name: MODEL_NAME.to_string(),
                    message: format!("AI稼働中 ({})", MODEL_NAME),
                })
            } else {
                Ok(AiStatusResult {
                    running: true,
                    model_installed: false,
                    model_name: MODEL_NAME.to_string(),
                    message: format!("Ollama起動中 / {} 未導入", MODEL_NAME),
                })
            }
        }
        _ => Ok(AiStatusResult {
            running: false,
            model_installed: false,
            model_name: MODEL_NAME.to_string(),
            message: "AI未接続 (オフライン簡易ヒント)".to_string(),
        }),
    }
}

fn add_line_numbers(code: &str) -> String {
    code.lines()
        .enumerate()
        .map(|(idx, line)| format!("{:>2} | {}", idx + 1, line))
        .collect::<Vec<_>>()
        .join("\n")
}

fn extract_error_line(err: &str) -> Option<usize> {
    let mut last_line = None;
    for part in err.split("line ") {
        let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
        if let Ok(n) = digits.parse::<usize>() {
            last_line = Some(n);
        }
    }
    last_line
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn ask_ai_hint(
    user_code: String,
    task_prompt: String,
    hint_level: u8,
    error_message: Option<String>,
    is_kid_mode: Option<bool>,
    caller_file: Option<String>,
    caller_line: Option<usize>,
    error_file: Option<String>,
    error_code: Option<String>,
    error_line: Option<usize>,
) -> Result<AiHintResult, String> {
    let err_trimmed = error_message.unwrap_or_default().trim().to_string();
    let has_error = !err_trimmed.is_empty();

    let caller_name = caller_file
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "main.py".to_string());
    let err_file_name = error_file.filter(|s| !s.trim().is_empty());
    let err_file_code = error_code.filter(|s| !s.trim().is_empty());

    // 呼び出し元とは別のファイルでエラーが起き、両方のコードが揃っているか判定
    let is_cross_file = has_error
        && matches!(
            (&err_file_name, &err_file_code),
            (Some(ef), Some(_)) if ef != &caller_name
        );

    let analysis_type = if is_cross_file {
        "cross_file_error"
    } else if has_error {
        "error"
    } else {
        "logic"
    }
    .to_string();

    let numbered_caller = add_line_numbers(&user_code);

    let tone_instruction = if is_kid_mode.unwrap_or(true) {
        "小学生〜中学生にもわかるやさしい日本語（専門用語はかみ砕いて）で回答してください。"
    } else {
        "プログラミング初学者向けに丁寧でわかりやすい日本語で回答してください。"
    };

    let prompt = if is_cross_file {
        let ef = err_file_name.as_deref().unwrap_or("module.py");
        let ec = err_file_code.as_deref().unwrap_or("");
        let numbered_callee = add_line_numbers(ec);
        let relation_hint = match (caller_line, error_line) {
            (Some(cl), Some(el)) => format!(
                "{} の {}行目 から呼び出された {} の {}行目 でエラーが発生しています。",
                caller_name, cl, ef, el
            ),
            (None, Some(el)) => format!(
                "{} から呼び出された {} の {}行目 でエラーが発生しています。",
                caller_name, ef, el
            ),
            _ => format!("{} から呼び出された {} でエラーが発生しています。", caller_name, ef),
        };

        let level_instruction = match hint_level {
            1 => "【第1段階（関係ファイルと場所）】：呼び出し元と呼び出し先のどちらのファイルの何行目に注目すべきか、そしてエラーの意味をやさしい日本語で1〜2文で伝えてください。修正コードはまだ書かないでください。",
            2 => "【第2段階（両コードの原因解説）】：呼び出し元と呼び出し先の両方のコードを見比べて、なぜエラーが起きているのか（渡した引数の数や型、関数名・変数名のズレなど）を2〜3文でわかりやすく説明してください。",
            _ => "【第3段階（双方の視点からの具体的な修正提案）】：①呼び出し先ファイルを直す場合 と ②呼び出し元ファイルを直す場合（片方のみが適切ならその理由も含めて）の具体的な修正後のPythonコード例をファイル名付きで教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\
            複数ファイルを連携（import）して実行した際にプログラムエラーが発生しました。\n\
            必ず「呼び出し元」と「エラー発生先」の両方のコードを参照して分析してください。\n\n\
            【状況】\n{}\n{}\n\n\
            【呼び出し元コード: {}（行番号付き）】\n{}\n\n\
            【エラー発生先コード: {}（行番号付き）】\n{}\n\n\
            【発生したエラー内容】\n{}\n\n\
            【指示】\n{}",
            tone_instruction,
            task_prompt,
            relation_hint,
            caller_name,
            numbered_caller,
            ef,
            numbered_callee,
            err_trimmed,
            level_instruction
        )
    } else if has_error {
        let level_instruction = match hint_level {
            1 => "【第1段階（エラーの翻訳と場所）】：発生したエラーの意味をやさしい日本語で1文で説明し、コードの何行目に注目すべきかだけ伝えてください。修正後のコードはまだ書かないでください。",
            2 => "【第2段階（エラーの原因解説）】：エラーメッセージの内容をもとに、なぜその行でエラーが起きたのか（文法ルールや型の違いなど）を2〜3文でわかりやすく説明してください。",
            _ => "【第3段階（具体的な修正案）】：エラーを解消するために、何行目のどこをどう書き換えればよいか、具体的な修正後のPythonコード例を示して教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\
            Pythonの実行中にプログラムエラーが発生しました。エラー内容と行番号付きコードの両方を分析してください。\n\n\
            【課題内容】\n{}\n\n\
            【受講者のコード: {}（行番号付き）】\n{}\n\n\
            【発生したエラー内容】\n{}\n\n\
            【指示】\n{}",
            tone_instruction, task_prompt, caller_name, numbered_caller, err_trimmed, level_instruction
        )
    } else {
        let level_instruction = match hint_level {
            1 => "【第1段階（着眼点）】：どの行や変数、処理を見直すべきか、注目ポイントを1〜2文で示してください。答えはまだ教えないでください。",
            2 => "【第2段階（考え方の解説）】：期待される出力と実際の出力の違いがなぜ起きているか、考え方や計算手順、必要な関数の使い方をわかりやすく2〜3文で説明してください。",
            _ => "【第3段階（具体的な修正案）】：コードのどの部分をどう書き換えれば正解になるか、具体的な修正後のPythonコード片を挙げて教えてください。",
        };

        format!(
            "あなたはプログラミング初学者向けのメンターAIです。{}\n\n\
            【課題内容・実行結果】\n{}\n\n\
            【受講者のコード（行番号付き）】\n{}\n\n\
            【指示】\n{}",
            tone_instruction, task_prompt, numbered_caller, level_instruction
        )
    };

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    let body = json!({
        "model": MODEL_NAME,
        "prompt": prompt,
        "stream": false,
        "keep_alive": "10m",
        "options": {
            "num_predict": 260,
            "temperature": 0.3
        }
    });

    let url = format!("{}/api/generate", OLLAMA_BASE_URL);
    #[allow(clippy::collapsible_if)]
    if let Ok(resp) = client.post(&url).json(&body).send().await {
        if let Ok(data) = resp.json::<OllamaResp>().await {
            if let Some(text) = data.response {
                let trimmed = text.trim().to_string();
                if !trimmed.is_empty() {
                    return Ok(AiHintResult {
                        hint: trimmed,
                        level: hint_level,
                        source: "ollama".to_string(),
                        analysis_type,
                    });
                }
            }
        }
    }

    // Ollama未起動・応答なし時のフォールバック分析
    let fallback = if is_cross_file {
        generate_cross_file_fallback(
            &caller_name,
            caller_line,
            err_file_name.as_deref().unwrap_or("module.py"),
            error_line,
            &err_trimmed,
            hint_level,
        )
    } else if has_error {
        generate_error_fallback(&err_trimmed, &user_code, hint_level)
    } else {
        generate_logic_fallback(&task_prompt, &user_code, hint_level)
    };

    Ok(AiHintResult {
        hint: fallback,
        level: hint_level,
        source: "fallback".to_string(),
        analysis_type,
    })
}

fn generate_cross_file_fallback(
    caller_file: &str,
    caller_line: Option<usize>,
    error_file: &str,
    error_line: Option<usize>,
    err: &str,
    level: u8,
) -> String {
    let caller_pos = caller_line
        .map(|n| format!("`{}` の **{}行目**", caller_file, n))
        .unwrap_or_else(|| format!("`{}`", caller_file));
    let err_pos = error_line
        .map(|n| format!("`{}` の **{}行目**", error_file, n))
        .unwrap_or_else(|| format!("`{}`", error_file));
    let summary_line = err.lines().last().unwrap_or(err);

    if err.contains("TypeError") && err.contains("argument") {
        match level {
            1 => format!(
                "🔗 **【ファイル間の引数のズレ】** {} から呼び出した {} で、渡した値（引数）の数が合っていないよ！",
                caller_pos, err_pos
            ),
            2 => format!(
                "💡 **【原因】** `{}` が定義している `def 関数名(...)` の引数の数と、`{}` から呼び出すときにカッコの中へ渡している値の数が一致していないよ。\n詳細: `{}`",
                error_file, caller_file, summary_line
            ),
            _ => format!(
                "🛠️ **【2つの直し方提案】**\n\
                ① **`{}` を直す場合**：呼び出し元の `関数名(...)` に渡す値の数を、`{}` の `def` と同じ数にそろえる\n\
                ② **`{}` を直す場合**：`def 関数名(...):` のカッコ内の引数を呼び出し元の使い方に合わせる",
                caller_file, error_file, error_file
            ),
        }
    } else if err.contains("NameError") {
        match level {
            1 => format!(
                "🔗 **【別ファイル内の名前エラー】** {} から呼ばれた {} で、決まっていない変数名や関数名が使われているよ！",
                caller_pos, err_pos
            ),
            2 => format!(
                "💡 **【原因】** `{}` の中で `{}` が起きているよ。変数を定義し忘れているか、`{}` から引数として受け取り忘れている可能性があるよ。",
                error_file, summary_line, caller_file
            ),
            _ => format!(
                "🛠️ **【2つの直し方提案】**\n\
                ① **`{}` を直す場合**：{} 付近で使っている変数を事前に定義する（またはスペルミスを直す）\n\
                ② **`{}` から渡す場合**：`{}` の関数の引数に追加し、{} 側からもその値を渡すようにそろえる",
                error_file, err_pos, caller_file, error_file, caller_pos
            ),
        }
    } else if err.contains("AttributeError") {
        match level {
            1 => format!(
                "🔗 **【関数名の不一致】** {} で呼び出そうとした関数や変数が、`{}` の中に見つからないよ！",
                caller_pos, error_file
            ),
            2 => format!(
                "💡 **【原因】** `{}` と出ているよ。`{}` に書かれている `def 関数名` のスペルと、`{}` 側の呼び出し名が少し違っている可能性が高いよ。",
                summary_line, error_file, caller_file
            ),
            _ => format!(
                "🛠️ **【2つの直し方提案】**\n\
                ① **`{}` を直す場合**：呼び出している関数名を、`{}` に実際にある `def ...` の名前と一致させる\n\
                ② **`{}` を直す場合**：呼び出したい関数を `def 関数名(...):` として新しく定義する",
                caller_file, error_file, error_file
            ),
        }
    } else if err.contains("SyntaxError") || err.contains("IndentationError") {
        match level {
            1 => format!(
                "🔗 **【呼び出し先ファイルの文法エラー】** {} から読み込んだ {} の書き方にルール違反があるよ！",
                caller_pos, err_pos
            ),
            2 => format!(
                "💡 **【原因】** `{}` 側ではなく、読み込まれた `{}` の文法（カッコや `:` の付け忘れ、インデントのズレ）で止まっているよ。\n詳細: `{}`",
                caller_file, error_file, summary_line
            ),
            _ => format!(
                "🛠️ **【直し方】**\nまず **`{}`** を開いて {} 付近のカッコ `()`・コロン `:`・行頭スペースを直してから、もう一度 `{}` を実行してみよう！",
                error_file, err_pos, caller_file
            ),
        }
    } else {
        match level {
            1 => format!(
                "🔗 **【複数ファイル間のエラー】** {} から呼び出した {} でエラーが起きているよ：`{}`",
                caller_pos, err_pos, summary_line
            ),
            2 => format!(
                "💡 **【原因】** `{}` が渡した値と、`{}` 側の処理内容がかみ合っていない可能性があるよ（`{}`）。両方の行を見比べてみよう。",
                caller_file, error_file, summary_line
            ),
            _ => format!(
                "🛠️ **【2つの直し方提案】**\n\
                ① **`{}` を直す場合**：{} の処理でエラー（`{}`）が起きないよう計算や変数の扱いを見直す\n\
                ② **`{}` を直す場合**：{} から渡している値の種類（文字・数字など）や個数が合っているか確認する",
                error_file, err_pos, summary_line, caller_file, caller_pos
            ),
        }
    }
}

fn generate_error_fallback(err: &str, code: &str, level: u8) -> String {
    let line_label = extract_error_line(err)
        .map(|n| format!("**{}行目付近**", n))
        .unwrap_or_else(|| "エラーが出ている行".to_string());
    let summary_line = err.lines().last().unwrap_or(err);

    if err.contains("IndentationError") {
        match level {
            1 => format!("🚨 **【インデント（字下げ）エラー】** {} の行頭のスペース数に問題があるよ！", line_label),
            2 => "💡 **【原因】** Pythonでは `if` や `for` の次の行は、半角スペース4つぶん字下げ（インデント）をそろえるルールがあるよ。全角スペースが混ざっていないかも確認しよう。".to_string(),
            _ => "🛠️ **【直し方】** `if` / `elif` / `else` / `for` の直後の行を `Tab` キー（半角スペース4つ）でそろえ、不要な先頭スペースを消してみよう！".to_string(),
        }
    } else if err.contains("SyntaxError") {
        match level {
            1 => format!("🚨 **【文法エラー（SyntaxError）】** {} の書き方にルール違反があるよ！", line_label),
            2 => "💡 **【原因】** カッコ `()` やクォーテーション `\"` の閉じ忘れ、`if` / `for` 行末のコロン `:` の付け忘れ、または全角文字が記号に混ざっている可能性が高いよ。".to_string(),
            _ => format!("🛠️ **【直し方】** {} とその1つ上の行を見直して、以下をチェックしよう：\n- `\"` や `(` がペアで閉じているか\n- `if` / `elif` / `else` / `for` の末尾に `:` があるか\n- カッコや記号が半角になっているか\n\nエラー詳細: `{}`", line_label, summary_line),
        }
    } else if err.contains("NameError") {
        match level {
            1 => format!("🚨 **【名前エラー（NameError）】** {} で、まだ作られていない変数や関数名を使っているよ！", line_label),
            2 => format!("💡 **【原因】** `{}` と出ているよ。変数名や `print` などのスペルミス（大文字・小文字の違い含む）、または変数に値を入れる前に使っていないか確認しよう。", summary_line),
            _ => format!("🛠️ **【直し方】** {} で使っている名前のスペルを、定義した行（`変数名 = ...`）と1文字ずつ見比べてそろえよう。文字列のつもりなら `\"...\"` で囲む必要があるよ！", line_label),
        }
    } else if err.contains("TypeError") {
        match level {
            1 => format!("🚨 **【型エラー（TypeError）】** {} で、データの種類（文字と数字など）が合っていないよ！", line_label),
            2 => "💡 **【原因】** Pythonでは文字列（`\"...\"`）と数値（`10` など）をそのまま `+` でつなげることができないよ。".to_string(),
            _ => {
                if code.contains('+') {
                    "🛠️ **【直し方】** 数字を文字とつなぐときは `str(...)` で囲もう！\n\n```python\nprint(\"結果: \" + str(数値の変数))\n```".to_string()
                } else {
                    format!("🛠️ **【直し方】** {} で関数に渡している値の種類や個数が合っているか確認しよう。\nエラー詳細: `{}`", line_label, summary_line)
                }
            }
        }
    } else if err.contains("ZeroDivisionError") {
        match level {
            1 => format!("🚨 **【0除算エラー】** {} で「0で割り算」をしてしまっているよ！", line_label),
            2 => "💡 **【原因】** プログラムではどんな数字も 0 で割ることはできないんだ。割る数が入っている変数を確認しよう。".to_string(),
            _ => "🛠️ **【直し方】** `/` や `//` や `%` の右側にある変数や数値が `0` にならないように見直そう！".to_string(),
        }
    } else if err.contains("IndexError") {
        match level {
            1 => format!("🚨 **【範囲外エラー（IndexError）】** {} でリストの長さを超えた番号を取り出そうとしているよ！", line_label),
            2 => "💡 **【原因】** Pythonのリストの番号は `0` から始まるよ。3つ入っているリストの最後の番号は `2` になるんだ。".to_string(),
            _ => "🛠️ **【直し方】** `リスト[番号]` の番号や `range(...)` の回数がリストの個数を超えていないか直してみよう！".to_string(),
        }
    } else if err.contains("ValueError") {
        match level {
            1 => format!("🚨 **【値エラー（ValueError）】** {} で変換や計算できない値が渡されているよ！", line_label),
            2 => "💡 **【原因】** たとえば数字以外の文字を `int(...)` で整数に変換しようとしたときなどに発生するよ。".to_string(),
            _ => format!("🛠️ **【直し方】** {} に渡している中身が正しい形式（数字だけなど）になっているか確認しよう。\nエラー詳細: `{}`", line_label, summary_line),
        }
    } else {
        match level {
            1 => format!("🚨 **【プログラムエラー】** {} でエラーが発生したよ：`{}`", line_label, summary_line),
            2 => format!("💡 **【原因】** 実行時に `{}` が起きたよ。該当行のスペル・記号・変数の値を確認してみよう。", summary_line),
            _ => format!("🛠️ **【直し方】** {} のコードを1つずつ見直して、`{}` の原因になっている部分を書き換えて再実行してみよう。", line_label, summary_line),
        }
    }
}

/// 第2段階（AIコード妥当性評価：20点満点）の評価結果
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiValidityEvaluation {
    pub score: u32,
    pub reason: String,
    pub is_hardcoded: bool,
    pub source: String,
}

#[derive(Deserialize)]
struct AiValidityJsonResp {
    score: Option<i64>,
    is_hardcoded: Option<bool>,
    reason: Option<String>,
}

/// 第2段階採点：ローカル Ollama を使ってコード妥当性（0〜20点）とハードコーディング有無を評価する
pub async fn evaluate_code_validity_with_ai(
    code: &str,
    task_title: &str,
    task_description: &str,
    expected_summary: &str,
    is_kid_mode: bool,
) -> Result<AiValidityEvaluation, String> {
    let numbered_code = add_line_numbers(code);
    let tone = if is_kid_mode {
        "小学生〜中学生にもわかるやさしい日本語（1〜2文）"
    } else {
        "プログラミング初学者向けに丁寧な日本語（1〜2文）"
    };

    let prompt = format!(
        "あなたはPythonプログラミング課題の採点アシスタントです。\n\
        受講者のコードの「妥当性（20点満点）」を評価し、必ず以下のJSON形式のみで返答してください（Markdownや余計な説明は不要）。\n\
        {{\n\
          \"score\": 0から20の整数,\n\
          \"is_hardcoded\": true または false,\n\
          \"reason\": \"{}で評価理由を簡潔に記述\"\n\
        }}\n\n\
        【評価基準】\n\
        - 読みやすさ・適切な変数や構文の使い方・ロジックの妥当性を20点満点で採点する。\n\
        - 計算や条件分岐・ループを使わず、期待出力の文字列だけをそのまま丸暗記して print している明らかなハードコーディングの場合は is_hardcoded を true にし、score は 5 点以下にする。\n\
        - 単純な出力課題（printするだけの課題）はハードコーディング扱いにしない。\n\n\
        【課題】{}\n{}\n【期待される出力例】{}\n\n\
        【受講者のコード（行番号付き）】\n{}",
        tone, task_title, task_description, expected_summary, numbered_code
    );

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_millis(800))
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| format!("AIクライアント初期化失敗: {}", e))?;

    let body = json!({
        "model": MODEL_NAME,
        "prompt": prompt,
        "stream": false,
        "format": "json",
        "keep_alive": "10m",
        "options": {
            "num_predict": 120,
            "temperature": 0.2
        }
    });

    let url = format!("{}/api/generate", OLLAMA_BASE_URL);
    let resp = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|_| "ローカルAI（Ollama）に接続できませんでした。".to_string())?;

    if !resp.status().is_success() {
        return Err(format!("ローカルAIがエラー応答を返しました (HTTP {})。", resp.status()));
    }

    let data = resp
        .json::<OllamaResp>()
        .await
        .map_err(|_| "ローカルAIの応答形式を読み取れませんでした。".to_string())?;

    let raw_text = data
        .response
        .unwrap_or_default()
        .trim()
        .to_string();

    if raw_text.is_empty() {
        return Err("ローカルAIからの評価応答が空でした。".to_string());
    }

    // JSON本体を抽出（万一コードフェンスが混ざった場合にも対応）
    let json_slice = if let (Some(start), Some(end)) = (raw_text.find('{'), raw_text.rfind('}')) {
        &raw_text[start..=end]
    } else {
        raw_text.as_str()
    };

    let parsed: AiValidityJsonResp = serde_json::from_str(json_slice)
        .map_err(|_| "ローカルAIの評価JSONを解析できませんでした。".to_string())?;

    let is_hardcoded = parsed.is_hardcoded.unwrap_or(false);
    let mut score = parsed.score.unwrap_or(0).clamp(0, 20) as u32;
    if is_hardcoded && score > 5 {
        score = 5;
    }

    let reason = parsed
        .reason
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if is_hardcoded {
                "計算や条件の仕組みを使わず結果だけをそのまま書いているようです。変数や構文を使って組み立ててみよう。".to_string()
            } else {
                "コードの構造とロジックを確認しました。".to_string()
            }
        });

    Ok(AiValidityEvaluation {
        score,
        reason,
        is_hardcoded,
        source: "ollama".to_string(),
    })
}

fn generate_logic_fallback(task: &str, code: &str, level: u8) -> String {
    if task.contains("年齢") || code.contains("age") {
        match level {
            1 => "🔍 **【注目ポイント】** 変数 `age` の計算式（`10 + 5`）に注目してみよう！".to_string(),
            2 => "💡 **【考え方】** 目標の出力は「10さい」なのに、今は「15さい」になっているよ。5を足す必要があるかな？".to_string(),
            _ => "🛠️ **【具体的な直し方】**\n`age = 10 + 5` を `age = 10` に書き換えてみよう！\n\n```python\nage = 10\nprint(\"ねんれいは \" + str(age) + \"さいです\")\n```".to_string(),
        }
    } else if task.contains("偶数") || task.contains("奇数") {
        match level {
            1 => "🔍 **【注目ポイント】** `if num % 2 == 0:` の条件判定と、その後の `print` 文の文字に注目しよう！".to_string(),
            2 => "💡 **【考え方】** 2で割った余りが0なら「偶数」、それ以外なら「奇数」だよ。期待される出力フォーマットと一致しているか確認しよう。".to_string(),
            _ => "🛠️ **【具体的な直し方】**\n```python\nif num % 2 == 0:\n    print(\"偶数です\")\nelse:\n    print(\"奇数です\")\n```".to_string(),
        }
    } else {
        match level {
            1 => "🔍 **【注目ポイント】** コードの最後の行と、画面の「期待される出力」を見比べてみよう！".to_string(),
            2 => "💡 **【考え方】** 出力結果の文字（スペースや改行、余計な記号）が目標と少しずれている可能性があるよ。".to_string(),
            _ => "🛠️ **【具体的な直し方】** 目標の文字列と一文字ずつ一致するように `print(...)` の中の文字を整えてみよう！".to_string(),
        }
    }
}