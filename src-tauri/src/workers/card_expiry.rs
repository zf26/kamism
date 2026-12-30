//! 卡密过期同步（定时任务）
//!
//! 卡密的 `status='expired'` 在库里是**惰性标记**：只有「过期后再次尝试激活」才会被
//! public_api 写成 expired，因此大量到期卡在库里还是 `active`。
//! 列表/详情/统计/导出已经按 `expires_at` 实时兜底（见 `Card::effective_status`），
//! 但任何直接读 `status` 的下游逻辑（如解绑设备会把 active 的卡重置成 unused）
//! 仍会踩坑。这个任务定时把「active 且已过 expires_at」的卡刷成 expired，
//! 让数据库状态与真实状态保持一致。

use crate::db::DbPool;

/// 把「active 但 expires_at 已过」的卡密标记为 expired，返回受影响行数
pub async fn expire_cards_once(pool: &DbPool) -> Result<u64, sqlx::Error> {
    let res = sqlx::query(
        "UPDATE cards SET status = 'expired' WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= NOW()",
    )
    .execute(pool)
    .await?;
    Ok(res.rows_affected())
}
