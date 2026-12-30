//! GET /health — 依赖健康检查
//!
//! 返回 DB / Redis / MQ 三个依赖的连通性状态，以及运行时长。
//! 无需鉴权，供监控系统（Uptime Robot、Prometheus 等）直接轮询。
//!
//! 响应示例（全部健康）：
//! ```json
//! { "status":"ok","db":"ok","redis":"ok","mq":"ok",
//!   "uptime_secs":3721,"process_uptime_secs":38,
//!   "started_at":"2026-12-30T13:15:26+00:00","boot_count":7 }
//! ```
//! 任意依赖不健康时 HTTP 状态码返回 503，status 字段为 "degraded"。
//!
//! `uptime_secs` 是**服务累计运行时间**：以 `service_meta` 表里持久化的
//! `first_started_at` 为准，重启不归零；`process_uptime_secs` 才是当前进程的运行时长。

use crate::db::DbPool;
use crate::middleware::auth::AppState;
use axum::{
    extract::State,
    http::StatusCode,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde_json::json;
use std::sync::OnceLock;
use std::time::Instant;

/// 当前进程的启动时刻（单调时钟），用于 process_uptime
static PROCESS_START: OnceLock<Instant> = OnceLock::new();
/// 服务「首次启动」时间：持久化在 service_meta 表，跨重启保留 → uptime_secs 以它为准
static FIRST_START: OnceLock<DateTime<Utc>> = OnceLock::new();
/// 启动次数（每次进程启动 +1，持久化）
static BOOT_COUNT: OnceLock<i64> = OnceLock::new();

/// 在 `start_server` 最早期调用。
///
/// `first_start` / `boot_count` 来自 `load_or_init_first_start`（DB 持久化）——
/// 只用 `Instant` 的话每次重启 uptime 都归零（旧实现的 bug）。
pub fn init_start_time(first_start: DateTime<Utc>, boot_count: i64) {
    PROCESS_START.get_or_init(Instant::now);
    FIRST_START.get_or_init(|| first_start);
    BOOT_COUNT.get_or_init(|| boot_count);
}

/// 读取服务的「首次启动时间」（不存在则写入当前时间），并把启动次数 +1。
/// 表：service_meta（014 迁移）。
pub async fn load_or_init_first_start(pool: &DbPool) -> (DateTime<Utc>, i64) {
    // 首次启动：写入当前时间；ON CONFLICT DO NOTHING 保证并发/重复调用只写一次
    if let Err(e) = sqlx::query(
        "INSERT INTO service_meta (key, value) VALUES ('first_started_at', EXTRACT(EPOCH FROM NOW())::bigint::text) \
         ON CONFLICT (key) DO NOTHING",
    )
    .execute(pool)
    .await
    {
        tracing::warn!("写入 first_started_at 失败: {}", e);
    }

    // 启动次数 +1
    let boot_count: i64 = sqlx::query_scalar(
        "INSERT INTO service_meta (key, value) VALUES ('boot_count', '1') \
         ON CONFLICT (key) DO UPDATE SET value = (service_meta.value::bigint + 1)::text, updated_at = NOW() \
         RETURNING value::bigint",
    )
    .fetch_one(pool)
    .await
    .unwrap_or_else(|e| {
        tracing::warn!("更新 boot_count 失败: {}", e);
        1
    });

    let epoch: i64 =
        sqlx::query_scalar("SELECT value::bigint FROM service_meta WHERE key = 'first_started_at'")
            .fetch_one(pool)
            .await
            .unwrap_or_else(|e| {
                tracing::warn!("读取 first_started_at 失败: {}", e);
                Utc::now().timestamp()
            });

    let first_start = DateTime::<Utc>::from_timestamp(epoch, 0).unwrap_or_else(Utc::now);
    (first_start, boot_count)
}

pub fn health_router() -> Router<AppState> {
    Router::new().route("/health", get(health_handler))
}

async fn health_handler(State(state): State<AppState>) -> impl IntoResponse {
    // uptime：以持久化的「首次启动时间」为准（重启不归零）；读不到时退回进程时钟
    let uptime = FIRST_START
        .get()
        .map(|t| (Utc::now() - *t).num_seconds().max(0) as u64)
        .unwrap_or_else(|| {
            PROCESS_START
                .get()
                .map(|t| t.elapsed().as_secs())
                .unwrap_or(0)
        });
    let process_uptime = PROCESS_START
        .get()
        .map(|t| t.elapsed().as_secs())
        .unwrap_or(0);

    // ── DB ──────────────────────────────────────────────────────────────
    let db_ok = sqlx::query("SELECT 1")
        .execute(&state.pool)
        .await
        .is_ok();

    // ── Redis ────────────────────────────────────────────────────────────
    let redis_ok = {
        let mut conn = state.redis.clone();
        redis::cmd("PING")
            .query_async::<String>(&mut conn)
            .await
            .map(|r| r == "PONG")
            .unwrap_or(false)
    };

    // ── RabbitMQ ─────────────────────────────────────────────────────────
    // ChannelStatus::connected() 返回 bool，表示 channel 当前是否处于 Connected 状态
    let mq_ok = state.mq_channel.status().connected();

    let all_ok = db_ok && redis_ok && mq_ok;
    let status_str = if all_ok { "ok" } else { "degraded" };
    let http_status = if all_ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };

    let body = json!({
        "status":      status_str,
        "db":          if db_ok    { "ok" } else { "error" },
        "redis":       if redis_ok { "ok" } else { "error" },
        "mq":          if mq_ok    { "ok" } else { "error" },
        "uptime_secs": uptime,
        "process_uptime_secs": process_uptime,
        "started_at":  FIRST_START.get().map(|t| t.to_rfc3339()),
        "boot_count":  BOOT_COUNT.get().copied(),
    });

    (http_status, Json(body))
}
