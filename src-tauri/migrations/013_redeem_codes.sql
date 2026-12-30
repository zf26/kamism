-- PRO 兑换码：管理员批量生成（无支付通道时人工发放），商户输入后兑换 pro 时长
CREATE TABLE IF NOT EXISTS redeem_codes (
    code TEXT PRIMARY KEY,
    days INTEGER NOT NULL CHECK (days > 0),
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    used_at TIMESTAMPTZ,
    used_by UUID REFERENCES merchants(id) ON DELETE SET NULL,
    used_by_email TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_redeem_codes_used_at ON redeem_codes(used_at);
CREATE INDEX IF NOT EXISTS idx_redeem_codes_created_at ON redeem_codes(created_at DESC);
