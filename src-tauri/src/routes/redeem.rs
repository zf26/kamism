//! PRO 兑换码：管理员批量生成（无支付通道时人工发放），商户输入后兑换 pro 时长。
//!
//! 设计要点：
//! · 兑换是**原子**的：事务内 `SELECT ... FOR UPDATE` 锁码 → `extend_plan` → 标记已用 → commit。
//!   并发两次兑换同一个码：第二次会排在锁上，拿到锁后看到 used_at 非空 → 直接报「已被使用」。
//! · 永久专业版不消耗码：`extend_plan` 返回 `Permanent`（不会写入），这里回滚、码保持可用。
//! · 语法：KMPRO-XXXX-XXXX-XXXX（不含 0/O/1/I 等易混字符），兑换时 trim + 转大写。

use crate::{
    middleware::{
        audit::admin_audit,
        auth::{admin_only, auth_middleware, AppState},
    },
    utils::{
        db_guard,
        jwt::Claims,
        mq,
        plan::{extend_plan, ExtendOutcome},
    },
};
use axum::{
    extract::{Query, State},
    middleware,
    routing::post,
    Extension, Json, Router,
};
use chrono::{DateTime, Utc};
use rand::Rng;
use serde::Deserialize;
use serde_json::{json, Value};
use uuid::Uuid;

pub fn redeem_router(state: AppState) -> Router<AppState> {
    Router::new()
        // 管理端（需管理员；写操作走 admin_audit 审计）
        .route("/admin/redeem-codes", post(gen_codes).get(list_codes))
        .route("/admin/redeem-codes/revoke", post(revoke_code))
        .route_layer(middleware::from_fn_with_state(state.clone(), admin_audit))
        .route_layer(middleware::from_fn(admin_only))
        .route_layer(middleware::from_fn_with_state(state.clone(), auth_middleware))
        // 商户端（仅需登录）
        .route("/redeem", post(redeem))
        .route_layer(middleware::from_fn_with_state(state.clone(), auth_middleware))
}

const CODE_ALPHABET: &[u8] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

fn gen_code() -> String {
    let mut rng = rand::thread_rng();
    let mut s = String::from("KMPRO");
    for _ in 0..3 {
        s.push('-');
        for _ in 0..4 {
            s.push(CODE_ALPHABET[rng.gen_range(0..CODE_ALPHABET.len())] as char);
        }
    }
    s
}

#[derive(Deserialize)]
pub struct GenReq {
    days: Option<i64>,
    count: Option<i64>,
    note: Option<String>,
}

async fn gen_codes(
    State(state): State<AppState>,
    Extension(claims): Extension<Claims>,
    Json(body): Json<GenReq>,
) -> Json<Value> {
    let days = body.days.unwrap_or(30);
    if !(1..=3650).contains(&days) {
        return Json(json!({ "success": false, "message": "天数需在 1-3650 之间" }));
    }
    let count = body.count.unwrap_or(1);
    if !(1..=200).contains(&count) {
        return Json(json!({ "success": false, "message": "数量需在 1-200 之间" }));
    }
    let note = body.note.unwrap_or_default().trim().to_string();
    if note.chars().count() > 80 {
        return Json(json!({ "success": false, "message": "备注最多 80 字" }));
    }
    let created_by = claims.email.clone();

    let mut out = Vec::with_capacity(count as usize);
    for _ in 0..count {
        let mut inserted: Option<String> = None;
        for _try in 0..8 {
            let code = gen_code();
            match sqlx::query_as::<_, (String,)>(
                "INSERT INTO redeem_codes(code, days, note, created_by) VALUES($1, $2, $3, $4)
                 ON CONFLICT (code) DO NOTHING RETURNING code",
            )
            .bind(&code)
            .bind(days as i32)
            .bind(&note)
            .bind(&created_by)
            .fetch_optional(&state.pool)
            .await
            {
                Ok(Some((c,))) => {
                    inserted = Some(c);
                    break;
                }
                Ok(None) => continue, // 极低概率撞码，重生成
                Err(e) => return db_guard::internal_error("生成兑换码", e),
            }
        }
        if let Some(c) = inserted {
            out.push(c);
        }
    }
    Json(json!({
        "success": true,
        "message": format!("已生成 {} 个 {} 天兑换码", out.len(), days),
        "data": { "codes": out, "days": days }
    }))
}

#[derive(Deserialize)]
pub struct ListQ {
    status: Option<String>,
    limit: Option<i64>,
}

#[derive(sqlx::FromRow, serde::Serialize)]
struct CodeRow {
    code: String,
    days: i32,
    note: String,
    created_by: String,
    created_at: DateTime<Utc>,
    used_at: Option<DateTime<Utc>>,
    used_by_email: String,
}

async fn list_codes(State(state): State<AppState>, Query(q): Query<ListQ>) -> Json<Value> {
    let limit = q.limit.unwrap_or(200).clamp(1, 500);
    let status = q.status.unwrap_or_default();
    let where_clause = match status.as_str() {
        "unused" => "WHERE used_at IS NULL",
        "used" => "WHERE used_at IS NOT NULL",
        _ => "",
    };
    let sql = format!(
        "SELECT code, days, note, created_by, created_at, used_at, used_by_email
           FROM redeem_codes {where_clause} ORDER BY created_at DESC LIMIT $1"
    );
    let codes: Vec<CodeRow> = match sqlx::query_as(&sql).bind(limit).fetch_all(&state.pool).await {
        Ok(r) => r,
        Err(e) => return db_guard::internal_error("查询兑换码列表", e),
    };
    let stats: (i64, i64) = match sqlx::query_as(
        "SELECT COUNT(*) FILTER (WHERE used_at IS NULL), COUNT(*) FROM redeem_codes",
    )
    .fetch_one(&state.pool)
    .await
    {
        Ok(s) => s,
        Err(e) => return db_guard::internal_error("统计兑换码", e),
    };
    Json(json!({
        "success": true,
        "data": { "codes": codes, "stats": { "unused": stats.0, "total": stats.1 } }
    }))
}

#[derive(Deserialize)]
pub struct RevokeReq {
    code: String,
}

async fn revoke_code(State(state): State<AppState>, Json(body): Json<RevokeReq>) -> Json<Value> {
    let code = body.code.trim().to_uppercase();
    if code.is_empty() {
        return Json(json!({ "success": false, "message": "兑换码不能为空" }));
    }
    match sqlx::query_as::<_, (String,)>(
        "DELETE FROM redeem_codes WHERE code = $1 AND used_at IS NULL RETURNING code",
    )
    .bind(&code)
    .fetch_optional(&state.pool)
    .await
    {
        Ok(Some((c,))) => Json(json!({ "success": true, "message": format!("已作废 {}", c) })),
        Ok(None) => Json(json!({ "success": false, "message": "兑换码不存在或已使用，无法作废" })),
        Err(e) => db_guard::internal_error("作废兑换码", e),
    }
}

#[derive(Deserialize)]
pub struct RedeemReq {
    code: String,
}

async fn redeem(
    State(state): State<AppState>,
    Extension(claims): Extension<Claims>,
    Json(body): Json<RedeemReq>,
) -> Json<Value> {
    let merchant_id = match Uuid::parse_str(&claims.sub) {
        Ok(id) => id,
        Err(_) => return Json(json!({ "success": false, "message": "无效用户ID" })),
    };
    let code = body.code.trim().to_uppercase();
    if code.len() < 6 || code.len() > 64 {
        return Json(json!({ "success": false, "message": "兑换码格式不正确" }));
    }

    let mut tx = match state.pool.begin().await {
        Ok(t) => t,
        Err(e) => return db_guard::internal_error("开启兑换事务", e),
    };

    let row = sqlx::query_as::<_, (i32, Option<DateTime<Utc>>)>(
        "SELECT days, used_at FROM redeem_codes WHERE code = $1 FOR UPDATE",
    )
    .bind(&code)
    .fetch_optional(&mut *tx)
    .await;

    let (days, used_at) = match row {
        Ok(Some(v)) => v,
        Ok(None) => {
            let _ = tx.rollback().await;
            return Json(json!({ "success": false, "message": "兑换码不存在" }));
        }
        Err(e) => return db_guard::internal_error("查询兑换码", e),
    };
    if used_at.is_some() {
        let _ = tx.rollback().await;
        return Json(json!({ "success": false, "message": "该兑换码已被使用" }));
    }

    match extend_plan(&mut *tx, merchant_id, days as i64).await {
        Ok(ExtendOutcome::Extended { expires_at }) => {
            let upd = sqlx::query(
                "UPDATE redeem_codes SET used_at = NOW(), used_by = $2, used_by_email = $3
                  WHERE code = $1 AND used_at IS NULL",
            )
            .bind(&code)
            .bind(merchant_id)
            .bind(&claims.email)
            .execute(&mut *tx)
            .await;
            match upd {
                Ok(r) if r.rows_affected() == 1 => {}
                Ok(_) => {
                    let _ = tx.rollback().await;
                    return Json(json!({ "success": false, "message": "兑换码状态异常，请重试" }));
                }
                Err(e) => return db_guard::internal_error("标记兑换码已用", e),
            }
            if let Err(e) = tx.commit().await {
                return db_guard::internal_error("提交兑换事务", e);
            }
            if let Err(e) = mq::publish_upgrade(&state.mq_channel, &merchant_id.to_string()).await {
                tracing::error!("发布升级消息失败 {}: {}", merchant_id, e);
            }
            Json(json!({
                "success": true,
                "message": format!("兑换成功，专业版已延长 {} 天", days),
                "data": { "days": days, "plan": "pro", "plan_expires_at": expires_at }
            }))
        }
        Ok(ExtendOutcome::Permanent) => {
            let _ = tx.rollback().await;
            Json(json!({ "success": false, "message": "您已是永久专业版，无需兑换（兑换码未消耗）" }))
        }
        Ok(ExtendOutcome::NotFound) => {
            let _ = tx.rollback().await;
            Json(json!({ "success": false, "message": "商户不存在" }))
        }
        Err(e) => db_guard::internal_error("兑换延长套餐", e),
    }
}
