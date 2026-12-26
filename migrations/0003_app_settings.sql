-- 系统设置表（存储自定义管理员口令哈希与会话版本号，不存明文）
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now', '+8 hours'))
);
