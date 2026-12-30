-- 服务元信息（跨重启保留）：首次启动时间、启动次数等
CREATE TABLE IF NOT EXISTS service_meta (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
