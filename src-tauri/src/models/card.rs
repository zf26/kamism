use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Card {
    pub id: Uuid,
    pub app_id: Uuid,
    pub merchant_id: Uuid,
    #[sqlx(rename = "code_encrypted")]
    pub code: String,
    pub duration_days: i32,
    pub max_devices: i32,
    pub status: String,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
    pub activated_at: Option<DateTime<Utc>>,
    pub expires_at: Option<DateTime<Utc>>,
}

impl Card {
    /// 对外展示/导出的「有效状态」。
    ///
    /// 数据库里的 `status='expired'` 是**惰性标记**：只有卡过期后再次尝试激活（public_api）
    /// 才会被 UPDATE 成 expired。一张到期但没人再动过的卡，库里 status 仍是 `active`，
    /// 只看 status 会把它显示成「使用中」（bug）。
    /// 所以对外输出统一走这里：`active` 且 `expires_at <= NOW()` → 视为 `expired`。
    pub fn effective_status(&self) -> String {
        if self.status == "active" {
            if let Some(exp) = self.expires_at {
                if exp <= Utc::now() {
                    return "expired".to_string();
                }
            }
        }
        self.status.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    fn card_with(status: &str, expires_at: Option<DateTime<Utc>>) -> Card {
        Card {
            id: Uuid::new_v4(),
            app_id: Uuid::new_v4(),
            merchant_id: Uuid::new_v4(),
            code: "enc".into(),
            duration_days: 30,
            max_devices: 1,
            status: status.into(),
            note: None,
            created_at: Utc::now(),
            activated_at: None,
            expires_at,
        }
    }

    /// 惰性过期：status 还是 active，但 expires_at 已过 → 对外必须显示 expired。
    /// 这正是商户反馈「过期了还显示使用中」的根因。
    #[test]
    fn effective_status_handles_lazy_expiry() {
        let expired = card_with("active", Some(Utc::now() - Duration::days(1)));
        assert_eq!(expired.effective_status(), "expired");

        let still_active = card_with("active", Some(Utc::now() + Duration::days(1)));
        assert_eq!(still_active.effective_status(), "active");

        // active 但没有 expires_at（异常/历史数据）：保持 active，不误伤
        let no_expiry = card_with("active", None);
        assert_eq!(no_expiry.effective_status(), "active");

        // 其它状态原样返回
        assert_eq!(card_with("unused", None).effective_status(), "unused");
        assert_eq!(card_with("disabled", Some(Utc::now() - Duration::days(1))).effective_status(), "disabled");
        assert_eq!(card_with("expired", None).effective_status(), "expired");
    }
}
