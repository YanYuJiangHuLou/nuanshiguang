-- 默认菜品分类（6 类）
INSERT OR IGNORE INTO categories (id, name, color_key, sort_order) VALUES
  (1, '荤菜', 'terracotta', 1),
  (2, '半荤', 'amber', 2),
  (3, '素菜', 'sage', 3),
  (4, '主食', 'wheat', 4),
  (5, '汤粥', 'sky', 5),
  (6, '水果', 'berry', 6);

-- 默认每餐配比区间（早餐 / 午餐 / 晚餐）
-- 早餐：荤0~1, 半荤0~1, 素1~2, 主食1~2, 汤粥1~1, 水果0~1
-- 午餐：荤1~1, 半荤1~1, 素1~2, 主食1~1, 汤粥1~1, 水果1~1
-- 晚餐：荤1~1, 半荤0~1, 素1~2, 主食1~1, 汤粥1~1, 水果0~1
INSERT OR IGNORE INTO meal_rules (meal_type, category_id, min_count, max_count) VALUES
  ('breakfast', 1, 0, 1),
  ('breakfast', 2, 0, 1),
  ('breakfast', 3, 1, 2),
  ('breakfast', 4, 1, 2),
  ('breakfast', 5, 1, 1),
  ('breakfast', 6, 0, 1),

  ('lunch', 1, 1, 1),
  ('lunch', 2, 1, 1),
  ('lunch', 3, 1, 2),
  ('lunch', 4, 1, 1),
  ('lunch', 5, 1, 1),
  ('lunch', 6, 1, 1),

  ('dinner', 1, 1, 1),
  ('dinner', 2, 0, 1),
  ('dinner', 3, 1, 2),
  ('dinner', 4, 1, 1),
  ('dinner', 5, 1, 1),
  ('dinner', 6, 0, 1);

-- 示例菜品库（36 道）
INSERT OR IGNORE INTO dishes (id, name, category_id, tags, description) VALUES
  -- 荤菜 (1)
  (1,  '红烧排骨',     1, '家常,下饭', '慢火收汁，软烂脱骨'),
  (2,  '香菇滑鸡',     1, '不辣,鲜嫩', '鸡腿肉配鲜香菇焖煮'),
  (3,  '糖醋里脊',     1, '酸甜,人气', '外酥里嫩，老少皆宜'),
  (4,  '黑椒牛肉粒',   1, '微辣,嫩滑', '配彩椒洋葱快炒'),
  (5,  '清蒸鲈鱼',     1, '清淡,无辣', '少刺鲜美，葱油提香'),
  (6,  '卤鸡腿',       1, '咸香,不辣', '秘制五香老卤'),
  (7,  '回锅肉',       1, '微辣,川味', '蒜苗豆豉炒五花'),
  -- 半荤 (2)
  (8,  '青椒肉丝',     2, '家常,微辣', '二八瘦肉配薄皮青椒'),
  (9,  '西红柿炒蛋',   2, '酸甜,人气', '沙瓤番茄搭土鸡蛋'),
  (10, '木须肉',       2, '不辣,营养', '木耳黄瓜鸡蛋肉片'),
  (11, '土豆烧牛肉',   2, '咸香,软糯', '绵密土豆吸满肉汁'),
  (12, '芹菜香干肉丝', 2, '清爽,不辣', '脆嫩西芹配熏香干'),
  (13, '蒜薹炒腊肉',   2, '咸香,下饭', '腊香浓郁'),
  (14, '虾仁蒸蛋',     2, '清淡,嫩滑', '滑嫩水蛋搭鲜虾仁'),
  -- 素菜 (3)
  (15, '清炒西兰花',   3, '清淡,脆嫩', '蒜蓉快炒锁住翠绿'),
  (16, '醋溜土豆丝',   3, '酸脆,人气', '爽脆开胃'),
  (17, '蒜蓉油麦菜',   3, '清淡,时蔬', '少油清爽'),
  (18, '麻婆豆腐',     3, '微辣,下饭', '嫩豆腐配温和豆瓣'),
  (19, '凉拌黄瓜木耳', 3, '爽口,凉菜', '开胃解腻'),
  (20, '干煸四季豆',   3, '微辣,干香', '外焦里嫩'),
  (21, '蚝油生菜',     3, '清淡,不辣', '清爽家常'),
  (22, '清炒菠菜',     3, '清淡,营养', '补铁应季绿叶菜'),
  -- 主食 (4)
  (23, '五常白米饭',   4, '经典',      '粒粒分明'),
  (24, '杂粮二米饭',   4, '健康,粗粮', '大米配小米与藜麦'),
  (25, '鲜肉小笼包',   4, '早餐,热乎', '皮薄汤鲜'),
  (26, '全麦花卷',     4, '早餐,松软', '葱香微咸'),
  (27, '奶黄馒头',     4, '早餐,微甜', '松软香甜'),
  (28, '手工煎饼',     4, '早餐,香脆', '搭配芝麻葱花'),
  -- 汤粥 (5)
  (29, '现磨红枣豆浆', 5, '早餐,温润', '低糖现磨'),
  (30, '小米南瓜粥',   5, '早餐,暖胃', '香甜绵滑'),
  (31, '皮蛋瘦肉粥',   5, '早餐,咸鲜', '熬煮绵绸'),
  (32, '紫菜蛋花汤',   5, '清淡,快手', '鲜香温热'),
  (33, '山药排骨汤',   5, '滋补,暖胃', '冬日慢炖'),
  (34, '冬瓜虾皮汤',   5, '清淡,解腻', '清甜鲜美'),
  -- 水果 (6)
  (35, '砂糖橘',       6, '应季,清甜', '皮薄多汁'),
  (36, '红富士苹果',   6, '脆甜,切盘', '每日鲜切');

-- 本周示例已发布食谱（2026-12-21 周一 ~ 2026-12-27 周日）
INSERT OR IGNORE INTO weekly_menus (id, week_start, title, status, note, published_at) VALUES
  (1, '2026-12-21', '冬至暖胃周食谱', 'published', '天气转凉，本周多安排了暖胃汤粥和应季砂糖橘；周五晚餐是团队暖冬火锅日，欢迎大家提前留言想吃的涮菜～', '2026-12-20 18:30:00');

-- 21 个餐次（周五晚餐 ID=15 设为特殊餐食）
INSERT OR IGNORE INTO meal_slots (id, weekly_menu_id, day_of_week, meal_type, is_special, special_label, note) VALUES
  (1,  1, 1, 'breakfast', 0, '', ''),
  (2,  1, 1, 'lunch',     0, '', ''),
  (3,  1, 1, 'dinner',    0, '', ''),
  (4,  1, 2, 'breakfast', 0, '', ''),
  (5,  1, 2, 'lunch',     0, '', ''),
  (6,  1, 2, 'dinner',    0, '', ''),
  (7,  1, 3, 'breakfast', 0, '', ''),
  (8,  1, 3, 'lunch',     0, '', ''),
  (9,  1, 3, 'dinner',    0, '', ''),
  (10, 1, 4, 'breakfast', 0, '', ''),
  (11, 1, 4, 'lunch',     0, '', ''),
  (12, 1, 4, 'dinner',    0, '', ''),
  (13, 1, 5, 'breakfast', 0, '', ''),
  (14, 1, 5, 'lunch',     0, '', ''),
  (15, 1, 5, 'dinner',    1, '暖冬火锅日', '番茄骨汤 + 微辣牛油双拼锅底，配肥牛卷、毛肚、手工虾滑与时蔬拼盘'),
  (16, 1, 6, 'breakfast', 0, '', ''),
  (17, 1, 6, 'lunch',     0, '', ''),
  (18, 1, 6, 'dinner',    0, '', ''),
  (19, 1, 7, 'breakfast', 0, '', ''),
  (20, 1, 7, 'lunch',     0, '', ''),
  (21, 1, 7, 'dinner',    0, '', '');

-- 周一 (1,2,3)
INSERT OR IGNORE INTO meal_slot_dishes (meal_slot_id, dish_id, sort_order) VALUES
  (1, 19, 1), (1, 25, 2), (1, 29, 3), (1, 36, 4),
  (2, 1, 1),  (2, 9, 2),  (2, 15, 3), (2, 23, 4), (2, 32, 5), (2, 35, 6),
  (3, 5, 1),  (3, 12, 2), (3, 17, 3), (3, 24, 4), (3, 34, 5),

-- 周二 (4,5,6)
  (4, 22, 1), (4, 26, 2), (4, 30, 3),
  (5, 2, 1),  (5, 8, 2),  (5, 16, 3), (5, 23, 4), (5, 33, 5), (5, 36, 6),
  (6, 4, 1),  (6, 14, 2), (6, 21, 3), (6, 24, 4), (6, 32, 5), (6, 35, 6),

-- 周三 (7,8,9)
  (7, 19, 1), (7, 27, 2), (7, 31, 3), (7, 35, 4),
  (8, 3, 1),  (8, 10, 2), (8, 17, 3), (8, 23, 4), (8, 34, 5), (8, 35, 6),
  (9, 6, 1),  (9, 18, 2), (9, 22, 3), (9, 23, 4), (9, 33, 5),

-- 周四 (10,11,12)
  (10, 21, 1), (10, 28, 2), (10, 29, 3),
  (11, 7, 1),  (11, 11, 2), (11, 15, 3), (11, 23, 4), (11, 32, 5), (11, 36, 6),
  (12, 2, 1),  (12, 9, 2),  (12, 20, 3), (12, 24, 4), (12, 34, 5),

-- 周五 (13,14,15-特殊餐)
  (13, 19, 1), (13, 25, 2), (13, 30, 3), (13, 36, 4),
  (14, 1, 1),  (14, 12, 2), (14, 16, 3), (14, 23, 4), (14, 33, 5), (14, 35, 6),
  (15, 35, 1),

-- 周六 (16,17,18)
  (16, 14, 1), (16, 22, 2), (16, 26, 3), (16, 31, 4),
  (17, 4, 1),  (17, 13, 2), (17, 17, 3), (17, 23, 4), (17, 32, 5), (17, 36, 6),
  (18, 5, 1),  (18, 15, 2), (18, 19, 3), (18, 24, 4), (18, 33, 5), (18, 35, 6),

-- 周日 (19,20,21)
  (19, 21, 1), (19, 27, 2), (19, 29, 3), (19, 35, 4),
  (20, 3, 1),  (20, 9, 2),  (20, 22, 3), (20, 23, 4), (20, 34, 5), (20, 36, 6),
  (21, 6, 1),  (21, 10, 2), (21, 16, 3), (21, 24, 4), (21, 32, 5);

-- 示例评价数据（让成员端和看板打开就有温度与内容）
INSERT OR IGNORE INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous)
SELECT msd.id, msd.dish_id, '2026-12-21', 'seed-user-1', 1, '排骨炖得非常软烂，汁拌饭超香！', '林晓', 0
FROM meal_slot_dishes msd WHERE msd.meal_slot_id = 2 AND msd.dish_id = 1;

INSERT OR IGNORE INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous)
SELECT msd.id, msd.dish_id, '2026-12-21', 'seed-user-2', 1, '砂糖橘好甜，希望能多来点', '', 1
FROM meal_slot_dishes msd WHERE msd.meal_slot_id = 2 AND msd.dish_id = 35;

INSERT OR IGNORE INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous)
SELECT msd.id, msd.dish_id, '2026-12-21', 'seed-user-3', 1, '鸡腿肉嫩滑，不辣很友好', '阿泽', 0
FROM meal_slot_dishes msd WHERE msd.meal_slot_id = 5 AND msd.dish_id = 2;

INSERT OR IGNORE INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous)
SELECT msd.id, msd.dish_id, '2026-12-21', 'seed-user-4', -1, '这次稍微有点咸了，下次少放点盐就完美', '', 1
FROM meal_slot_dishes msd WHERE msd.meal_slot_id = 11 AND msd.dish_id = 7;

INSERT OR IGNORE INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous)
SELECT msd.id, msd.dish_id, '2026-12-21', 'seed-user-5', 1, '山药排骨汤喝完整个人都暖了', '小周', 0
FROM meal_slot_dishes msd WHERE msd.meal_slot_id = 5 AND msd.dish_id = 33;

INSERT OR IGNORE INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous)
SELECT msd.id, msd.dish_id, '2026-12-21', 'seed-user-6', 0, '味道不错，稍微切薄一点会更好嚼', '陈然', 0
FROM meal_slot_dishes msd WHERE msd.meal_slot_id = 5 AND msd.dish_id = 16;

-- 示例许愿池
INSERT OR IGNORE INTO wishes (id, dish_name, category_id, reason, author_name, is_anonymous, client_id, status, admin_note, target_week) VALUES
  (1, '番茄牛腩',   1, '冬天配米饭和面条都绝了，微酸暖胃', '林晓', 0, 'seed-user-1', 'open',    '', '2026-12-28'),
  (2, '蒜蓉粉丝虾', 1, '周末加餐或者聚餐安排一次吧～',   '阿泽', 0, 'seed-user-3', 'open',    '', '2026-12-28'),
  (3, '玉米排骨汤', 5, '甜玉米炖汤小朋友和大朋友都爱喝', '',     1, 'seed-user-2', 'adopted', '已记入下周采购单，周三晚餐安排', '2026-12-28');

INSERT OR IGNORE INTO wish_votes (wish_id, client_id) VALUES
  (1, 'seed-user-1'), (1, 'seed-user-2'), (1, 'seed-user-3'), (1, 'seed-user-4'),
  (2, 'seed-user-3'), (2, 'seed-user-5'), (2, 'seed-user-6'),
  (3, 'seed-user-2'), (3, 'seed-user-1');

-- 示例公开意见箱
INSERT OR IGNORE INTO feedbacks (id, week_start, topic, content, author_name, is_anonymous, client_id, status, admin_reply, replied_at) VALUES
  (1, '2026-12-21', '口味', '最近天气冷，饭菜整体很香！就是回锅肉那顿略微偏咸，能不能稍微减一点点盐呀～', '', 1, 'seed-user-4', 'resolved', '收到啦！这周炒菜我们统一调淡了约 20% 盐分，餐边也会放一小罐辣椒油和生抽方便重口味的小伙伴自取。', '2026-12-24 19:20:00'),
  (2, '2026-12-21', '搭配', '早餐的杂粮和热粥真的很棒，希望能偶尔轮换一下黑米粥或豆沙包。', '小周', 0, 'seed-user-5', 'open', '', NULL);
