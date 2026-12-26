-- 分类组合配比规则（如：热炒 = 荤菜 + 半荤 + 素菜）

CREATE TABLE IF NOT EXISTS category_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS category_group_members (
  group_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  PRIMARY KEY (group_id, category_id),
  FOREIGN KEY (group_id) REFERENCES category_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS meal_group_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  group_id INTEGER NOT NULL,
  min_count INTEGER NOT NULL DEFAULT 0 CHECK (min_count >= 0),
  max_count INTEGER CHECK (max_count IS NULL OR max_count >= min_count),
  UNIQUE(meal_type, group_id),
  FOREIGN KEY (group_id) REFERENCES category_groups(id) ON DELETE CASCADE
);

-- 默认预置「热炒」分组（包含 荤菜、半荤、素菜）
INSERT OR IGNORE INTO category_groups (id, name, sort_order) VALUES (1, '热炒', 1);

INSERT OR IGNORE INTO category_group_members (group_id, category_id)
SELECT 1, id FROM categories WHERE name IN ('荤菜', '半荤', '素菜');

-- 默认三餐「热炒」合计区间（可由管理员随时在系统设置中修改）
INSERT OR IGNORE INTO meal_group_rules (meal_type, group_id, min_count, max_count) VALUES
  ('breakfast', 1, 1, 3),
  ('lunch',     1, 3, 4),
  ('dinner',    1, 2, 3);
