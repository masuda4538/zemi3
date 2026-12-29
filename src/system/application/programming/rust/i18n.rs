use serde_json::Value;
use std::sync::OnceLock;

/// 大人用・こども高学年用・こども低学年用の文言辞書 JSON（フロントエンドと単一ファイルを共有・ビルド時埋め込み）
const ADULT_LOCALE_JSON: &str = include_str!("../locales/adult.json");
const KID_HIGH_LOCALE_JSON: &str = include_str!("../locales/kid_high.json");
const KID_LOW_LOCALE_JSON: &str = include_str!("../locales/kid_low.json");

static ADULT_LOCALE_CACHE: OnceLock<Value> = OnceLock::new();
static KID_HIGH_LOCALE_CACHE: OnceLock<Value> = OnceLock::new();
static KID_LOW_LOCALE_CACHE: OnceLock<Value> = OnceLock::new();

fn parse_locale_json(raw: &str) -> Value {
    serde_json::from_str(raw).unwrap_or_else(|_| Value::Object(Default::default()))
}

fn locale_value(locale: &str) -> &'static Value {
    match locale {
        "kid_low" => KID_LOW_LOCALE_CACHE.get_or_init(|| parse_locale_json(KID_LOW_LOCALE_JSON)),
        "kid_high" | "kid" => {
            KID_HIGH_LOCALE_CACHE.get_or_init(|| parse_locale_json(KID_HIGH_LOCALE_JSON))
        }
        _ => ADULT_LOCALE_CACHE.get_or_init(|| parse_locale_json(ADULT_LOCALE_JSON)),
    }
}

/// audience_mode / is_kid_mode から利用するロケール識別子を解決する
pub fn resolve_locale(audience_mode: Option<&str>, is_kid_mode: Option<bool>) -> &'static str {
    if let Some(raw) = audience_mode {
        match raw.trim() {
            "kid_low" => return "kid_low",
            "kid_high" | "kid" => return "kid_high",
            "adult" => return "adult",
            _ => {}
        }
    }
    if is_kid_mode.unwrap_or(false) {
        "kid_high"
    } else {
        "adult"
    }
}

fn lookup_str<'a>(root: &'a Value, key: &str) -> Option<&'a str> {
    let mut cur = root;
    for part in key.split('.') {
        cur = cur.get(part)?;
    }
    cur.as_str()
}

/// 指定ロケールの文言を取得する（未定義キーは自動的に adult.json へフォールバック）
pub fn t_for(locale: &str, key: &str) -> String {
    if let Some(found) = lookup_str(locale_value(locale), key) {
        return found.to_string();
    }
    if locale != "adult" {
        if let Some(found) = lookup_str(locale_value("adult"), key) {
            return found.to_string();
        }
    }
    key.to_string()
}

/// 指定ロケールの文言を取得し、{name} 形式のプレースホルダを置換する
pub fn tf_for(locale: &str, key: &str, params: &[(&str, &str)]) -> String {
    let mut out = t_for(locale, key);
    for (name, val) in params {
        let placeholder = format!("{{{}}}", name);
        out = out.replace(&placeholder, val);
    }
    out
}

/// 大人用（既定）文言を取得する
pub fn t(key: &str) -> String {
    t_for("adult", key)
}

/// 大人用（既定）文言を取得し、{name} 形式のプレースホルダを置換する
pub fn tf(key: &str, params: &[(&str, &str)]) -> String {
    tf_for("adult", key, params)
}

/// フロントエンド向け文言 JSON 取得コマンド（fetch 不可環境向けのフォールバック兼共有窓口）
#[tauri::command]
pub fn get_locale_json(locale: String) -> Result<String, String> {
    match locale.trim() {
        "kid_low" => Ok(KID_LOW_LOCALE_JSON.to_string()),
        "kid_high" | "kid" => Ok(KID_HIGH_LOCALE_JSON.to_string()),
        _ => Ok(ADULT_LOCALE_JSON.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_all_locale_jsons_parse_and_resolve_keys() {
        assert_eq!(t_for("adult", "editor.run"), "実行");
        assert!(t_for("kid_high", "editor.run").contains("<ruby>"));
        assert_eq!(t_for("kid_low", "editor.run"), "うごかす！");

        assert_eq!(resolve_locale(Some("kid_low"), Some(false)), "kid_low");
        assert_eq!(resolve_locale(Some("kid_high"), Some(false)), "kid_high");
        assert_eq!(resolve_locale(None, Some(true)), "kid_high");
        assert_eq!(resolve_locale(None, None), "adult");

        let msg = tf_for("kid_low", "rust.executor.timeoutExceeded", &[("timeout_sec", "5")]);
        assert!(msg.contains("5びょう"));
        assert!(!msg.contains("{timeout_sec}"));
    }
}
