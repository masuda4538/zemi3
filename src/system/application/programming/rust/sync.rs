use serde::{Deserialize, Serialize};
use serde_json::json;

/// フロントエンドから受け取る同期対象レコード（コード本文は一切受け取らない）
#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SyncStudyLogInput {
    pub record_id: String,
    pub task_id: Option<String>,
    pub timestamp: String,
    pub is_passed: bool,
    pub score: Option<i32>,
    pub error_type: Option<String>,
    pub title: Option<String>,
    pub memo: Option<String>,
    pub caller_file: Option<String>,
    pub caller_line: Option<u32>,
    pub error_file: Option<String>,
    pub error_line: Option<u32>,
    pub code_hash: Option<String>,
}

/// 同期失敗レコードの詳細
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SyncFailedItem {
    pub record_id: String,
    pub reason: String,
}

/// 同期バッチ結果
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SyncBatchResult {
    pub connected: bool,
    pub synced_ids: Vec<String>,
    pub failed_items: Vec<SyncFailedItem>,
    pub message: String,
}

/// クラウド側の学習記録サマリー（ゲスト統合時の件数・期間提示用）
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CloudStudySummary {
    pub connected: bool,
    pub count: i64,
    pub oldest_at: Option<String>,
    pub newest_at: Option<String>,
    pub message: String,
}

/// ISO 8601 日時文字列を MariaDB DATETIME 形式（YYYY-MM-DD HH:MM:SS）に正規化する
pub fn normalize_datetime_for_mysql(iso: &str) -> String {
    if let Ok(dt) = chrono::DateTime::parse_from_rfc3339(iso) {
        return dt.format("%Y-%m-%d %H:%M:%S").to_string();
    }
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

/// Pure Rust SHA-256（復元不可ハッシュ生成・追加クレート不要）
#[allow(dead_code)]
pub fn sha256_hex(input: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];

    let bit_len = (input.len() as u64) * 8;
    let mut padded = input.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{:08x}", word));
    }
    out
}

/// 未同期の学習記録（メタデータのみ・コード本文非送信）を MariaDB へ重複防止付きで同期する
#[tauri::command]
pub async fn sync_study_logs(
    user_id: String,
    records: Vec<SyncStudyLogInput>,
) -> Result<SyncBatchResult, String> {
    let uid = user_id.trim();
    if uid.is_empty() || uid == "guest" {
        return Ok(SyncBatchResult {
            connected: crate::db::is_connected(),
            synced_ids: vec![],
            failed_items: vec![],
            message: "ゲストモードのためローカル保存のみ行います（ログイン後に同期できます）。".to_string(),
        });
    }

    if records.is_empty() {
        return Ok(SyncBatchResult {
            connected: crate::db::is_connected(),
            synced_ids: vec![],
            failed_items: vec![],
            message: "同期待ちの学習記録はありません。".to_string(),
        });
    }

    let pool = match crate::db::pool() {
        Ok(p) => p,
        Err(reason) => {
            let failed_items = records
                .iter()
                .map(|r| SyncFailedItem {
                    record_id: r.record_id.clone(),
                    reason: reason.clone(),
                })
                .collect();
            return Ok(SyncBatchResult {
                connected: false,
                synced_ids: vec![],
                failed_items,
                message: format!("データベース未接続のため同期待機中です（{}）", reason),
            });
        }
    };

    let mut synced_ids = Vec::new();
    let mut failed_items = Vec::new();

    for rec in records {
        let executed_at = normalize_datetime_for_mysql(&rec.timestamp);
        let details_json = json!({
            "title": rec.title,
            "memo": rec.memo,
            "callerFile": rec.caller_file,
            "callerLine": rec.caller_line,
            "errorFile": rec.error_file,
            "errorLine": rec.error_line,
            "codeHash": rec.code_hash
        })
        .to_string();

        // log_id（recordId）の一意性により重複登録を防止（INSERT IGNORE）
        let query_res = sqlx::query(
            "INSERT IGNORE INTO study_logs (log_id, user_id, task_id, executed_at, is_passed, score, error_type, details, sync_status) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'synced')",
        )
        .bind(&rec.record_id)
        .bind(uid)
        .bind(&rec.task_id)
        .bind(&executed_at)
        .bind(rec.is_passed)
        .bind(rec.score.unwrap_or(0))
        .bind(&rec.error_type)
        .bind(&details_json)
        .execute(pool)
        .await;

        match query_res {
            Ok(_) => synced_ids.push(rec.record_id),
            Err(e) => failed_items.push(SyncFailedItem {
                record_id: rec.record_id,
                reason: e.to_string(),
            }),
        }
    }

    let message = if failed_items.is_empty() {
        format!("{} 件の学習記録を同期しました。", synced_ids.len())
    } else {
        format!(
            "同期成功: {} 件 / 同期失敗: {} 件（ローカルに保持したまま再試行できます）",
            synced_ids.len(),
            failed_items.len()
        )
    };

    Ok(SyncBatchResult {
        connected: true,
        synced_ids,
        failed_items,
        message,
    })
}

/// ログインユーザーのクラウド側学習記録件数・対象期間を取得する（ゲスト記録統合確認用）
#[tauri::command]
pub async fn fetch_cloud_study_summary(user_id: String) -> Result<CloudStudySummary, String> {
    let uid = user_id.trim();
    if uid.is_empty() || uid == "guest" {
        return Ok(CloudStudySummary {
            connected: crate::db::is_connected(),
            count: 0,
            oldest_at: None,
            newest_at: None,
            message: "未ログインです。".to_string(),
        });
    }

    let pool = match crate::db::pool() {
        Ok(p) => p,
        Err(reason) => {
            return Ok(CloudStudySummary {
                connected: false,
                count: 0,
                oldest_at: None,
                newest_at: None,
                message: reason,
            });
        }
    };

    let row_res: Result<(i64, Option<String>, Option<String>), sqlx::Error> = sqlx::query_as(
        "SELECT COUNT(*), \
         DATE_FORMAT(MIN(executed_at), '%Y/%m/%d %H:%i'), \
         DATE_FORMAT(MAX(executed_at), '%Y/%m/%d %H:%i') \
         FROM study_logs WHERE user_id = ?",
    )
    .bind(uid)
    .fetch_one(pool)
    .await;

    match row_res {
        Ok((count, oldest_at, newest_at)) => Ok(CloudStudySummary {
            connected: true,
            count,
            oldest_at,
            newest_at,
            message: format!("クラウド側に {} 件の学習記録があります。", count),
        }),
        Err(e) => Ok(CloudStudySummary {
            connected: true,
            count: 0,
            oldest_at: None,
            newest_at: None,
            message: format!("クラウド記録の照会をスキップしました: {}", e),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sha256_hex_known_vector() {
        // FIPS 180-4 標準テストベクタ: sha256("abc")
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn test_normalize_datetime_for_mysql() {
        assert_eq!(
            normalize_datetime_for_mysql("2026-10-23T11:35:00+09:00"),
            "2026-10-23 11:35:00"
        );
    }
}
