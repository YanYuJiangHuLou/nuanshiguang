import { Hono } from 'hono';
import { handle } from 'hono/cloudflare-pages';
import { validateWeeklyMenu } from '../../shared/ratioValidator.ts';
import {
  type AdminMenuDraftInput,
  type Category,
  type CategoryColorKey,
  type CategoryGroup,
  type DishAnalyticsItem,
  type DishComment,
  type Feedback,
  type MealGroupRule,
  type MealRule,
  type MealSlot,
  type MealType,
  MEAL_TYPE_LABELS,
  MEAL_TYPE_ORDER,
  type RatingScore,
  type SlotDish,
  type WeeklyMenu,
  type Wish,
} from '../../shared/types.ts';
import {
  ADMIN_COOKIE_NAME,
  buildAdminCookieHeader,
  buildClearAdminCookieHeader,
  generateTokenVersion,
  getAuthSecret,
  hashPasscode,
  parseCookieValue,
  signAdminToken,
  timingSafeEqualStr,
  verifyAdminToken,
  verifyPasscodeHash,
} from '../lib/auth.ts';
import { addDays, getTodayCST, isValidDateStr, normalizeWeekStart } from '../lib/week.ts';

interface Env {
  DB: D1Database;
  ADMIN_PASSCODE?: string;
  AUTH_SECRET?: string;
}

const VALID_COLORS = new Set<CategoryColorKey>([
  'terracotta',
  'amber',
  'sage',
  'wheat',
  'sky',
  'berry',
  'lavender',
  'olive',
]);

const VALID_MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner']);

const app = new Hono<{ Bindings: Env }>().basePath('/api');

function getClientId(c: { req: { header: (name: string) => string | undefined } }): string {
  const raw = c.req.header('X-Client-Id') ?? '';
  const cleaned = raw.trim().slice(0, 80);
  return cleaned || 'anonymous-device';
}

function getEffectivePasscode(env: Env): string {
  return (env.ADMIN_PASSCODE ?? '').trim();
}

const SETTING_PASSCODE_HASH = 'admin_passcode_hash';
const SETTING_TOKEN_VERSION = 'admin_token_version';

interface AdminAuthState {
  passcodeHash: string | null;
  passcodeUpdatedAt: string | null;
  tokenVersion: string;
}

async function getAdminAuthState(db: D1Database): Promise<AdminAuthState> {
  const rows = (
    await db
      .prepare('SELECT key, value, updated_at FROM app_settings WHERE key IN (?, ?)')
      .bind(SETTING_PASSCODE_HASH, SETTING_TOKEN_VERSION)
      .all<{ key: string; value: string; updated_at: string }>()
  ).results ?? [];

  let passcodeHash: string | null = null;
  let passcodeUpdatedAt: string | null = null;
  let tokenVersion = '1';

  for (const row of rows) {
    if (row.key === SETTING_PASSCODE_HASH && row.value) {
      passcodeHash = row.value;
      passcodeUpdatedAt = row.updated_at ?? null;
    } else if (row.key === SETTING_TOKEN_VERSION && row.value) {
      tokenVersion = row.value;
    }
  }
  return { passcodeHash, passcodeUpdatedAt, tokenVersion };
}

async function verifyCurrentPasscode(
  provided: string,
  env: Env,
  storedHash: string | null
): Promise<boolean> {
  if (storedHash) {
    return verifyPasscodeHash(provided, storedHash);
  }
  const expected = getEffectivePasscode(env);
  if (!expected) return false;
  return timingSafeEqualStr(provided, expected);
}

async function isAdminAuthenticated(c: { req: { header: (name: string) => string | undefined }; env: Env }): Promise<boolean> {
  const cookieHeader = c.req.header('Cookie');
  const token = parseCookieValue(cookieHeader, ADMIN_COOKIE_NAME);
  if (!token) return false;
  const authState = await getAdminAuthState(c.env.DB);
  const secret = getAuthSecret(c.env);
  return verifyAdminToken(token, secret, authState.tokenVersion);
}

async function loadCategories(db: D1Database): Promise<Category[]> {
  const res = await db
    .prepare('SELECT id, name, color_key, sort_order, created_at FROM categories ORDER BY sort_order ASC, id ASC')
    .all<Category>();
  return res.results ?? [];
}

async function loadRules(db: D1Database): Promise<MealRule[]> {
  const res = await db
    .prepare('SELECT id, meal_type, category_id, min_count, max_count FROM meal_rules ORDER BY meal_type, category_id')
    .all<MealRule>();
  return res.results ?? [];
}

async function loadCategoryGroups(db: D1Database): Promise<CategoryGroup[]> {
  const [groupsRes, membersRes] = await Promise.all([
    db
      .prepare('SELECT id, name, sort_order FROM category_groups ORDER BY sort_order ASC, id ASC')
      .all<{ id: number; name: string; sort_order: number }>(),
    db
      .prepare('SELECT group_id, category_id FROM category_group_members ORDER BY group_id ASC, category_id ASC')
      .all<{ group_id: number; category_id: number }>(),
  ]);

  const memberMap = new Map<number, number[]>();
  for (const m of membersRes.results ?? []) {
    const arr = memberMap.get(m.group_id);
    if (arr) arr.push(m.category_id);
    else memberMap.set(m.group_id, [m.category_id]);
  }

  return (groupsRes.results ?? []).map((g) => ({
    ...g,
    category_ids: memberMap.get(g.id) ?? [],
  }));
}

async function loadGroupRules(db: D1Database): Promise<MealGroupRule[]> {
  const res = await db
    .prepare('SELECT id, meal_type, group_id, min_count, max_count FROM meal_group_rules ORDER BY meal_type, group_id')
    .all<MealGroupRule>();
  return res.results ?? [];
}

function createEmptySlots(): MealSlot[] {
  const slots: MealSlot[] = [];
  for (let day = 1; day <= 7; day++) {
    for (const mealType of MEAL_TYPE_ORDER) {
      slots.push({
        day_of_week: day,
        meal_type: mealType,
        is_special: false,
        special_label: '',
        note: '',
        dishes: [],
      });
    }
  }
  return slots;
}

async function loadWeeklyMenu(
  db: D1Database,
  weekStart: string,
  options: { publishedOnly: boolean; clientId?: string }
): Promise<WeeklyMenu | null> {
  const menuRow = await db
    .prepare(
      options.publishedOnly
        ? 'SELECT id, week_start, title, status, note, published_at, updated_at FROM weekly_menus WHERE week_start = ? AND status = \'published\''
        : 'SELECT id, week_start, title, status, note, published_at, updated_at FROM weekly_menus WHERE week_start = ?'
    )
    .bind(weekStart)
    .first<{
      id: number;
      week_start: string;
      title: string;
      status: 'draft' | 'published';
      note: string;
      published_at: string | null;
      updated_at: string | null;
    }>();

  if (!menuRow) return null;

  const slotRows = (
    await db
      .prepare(
        'SELECT id, day_of_week, meal_type, is_special, special_label, note FROM meal_slots WHERE weekly_menu_id = ? ORDER BY day_of_week, meal_type'
      )
      .bind(menuRow.id)
      .all<{
        id: number;
        day_of_week: number;
        meal_type: MealType;
        is_special: number;
        special_label: string;
        note: string;
      }>()
  ).results ?? [];

  const dishRows = (
    await db
      .prepare(
        `SELECT
           msd.id AS meal_slot_dish_id,
           msd.meal_slot_id,
           msd.dish_id,
           msd.sort_order,
           d.name,
           d.category_id,
           d.tags,
           d.description,
           c.name AS category_name,
           c.color_key
         FROM meal_slot_dishes msd
         JOIN meal_slots ms ON ms.id = msd.meal_slot_id
         JOIN dishes d ON d.id = msd.dish_id
         JOIN categories c ON c.id = d.category_id
         WHERE ms.weekly_menu_id = ?
         ORDER BY c.sort_order ASC, msd.sort_order ASC, msd.id ASC`
      )
      .bind(menuRow.id)
      .all<{
        meal_slot_dish_id: number;
        meal_slot_id: number;
        dish_id: number;
        sort_order: number;
        name: string;
        category_id: number;
        tags: string;
        description: string;
        category_name: string;
        color_key: CategoryColorKey;
      }>()
  ).results ?? [];

  const ratingRows = (
    await db
      .prepare(
        `SELECT
           dr.id,
           dr.meal_slot_dish_id,
           dr.client_id,
           dr.score,
           dr.comment,
           dr.author_name,
           dr.is_anonymous,
           dr.created_at,
           dr.updated_at
         FROM dish_ratings dr
         JOIN meal_slot_dishes msd ON msd.id = dr.meal_slot_dish_id
         JOIN meal_slots ms ON ms.id = msd.meal_slot_id
         WHERE ms.weekly_menu_id = ?
         ORDER BY dr.updated_at DESC, dr.id DESC`
      )
      .bind(menuRow.id)
      .all<{
        id: number;
        meal_slot_dish_id: number;
        client_id: string;
        score: RatingScore;
        comment: string;
        author_name: string;
        is_anonymous: number;
        created_at: string;
        updated_at: string;
      }>()
  ).results ?? [];

  const statsMap = new Map<
    number,
    {
      like_count: number;
      ok_count: number;
      dislike_count: number;
      my_score: RatingScore | null;
      my_comment: string;
      comments: DishComment[];
    }
  >();

  for (const r of ratingRows) {
    let entry = statsMap.get(r.meal_slot_dish_id);
    if (!entry) {
      entry = { like_count: 0, ok_count: 0, dislike_count: 0, my_score: null, my_comment: '', comments: [] };
      statsMap.set(r.meal_slot_dish_id, entry);
    }
    if (r.score === 1) entry.like_count++;
    else if (r.score === 0) entry.ok_count++;
    else if (r.score === -1) entry.dislike_count++;

    if (options.clientId && r.client_id === options.clientId) {
      entry.my_score = r.score;
      entry.my_comment = r.comment ?? '';
    }

    if (r.comment && r.comment.trim()) {
      entry.comments.push({
        id: r.id,
        score: r.score,
        comment: r.comment,
        author_name: r.is_anonymous ? '匿名成员' : (r.author_name || '团队成员'),
        is_anonymous: r.is_anonymous,
        created_at: r.created_at,
        updated_at: r.updated_at,
      });
    }
  }

  const dishesBySlot = new Map<number, SlotDish[]>();
  for (const d of dishRows) {
    const stat = statsMap.get(d.meal_slot_dish_id);
    const item: SlotDish = {
      meal_slot_dish_id: d.meal_slot_dish_id,
      dish_id: d.dish_id,
      name: d.name,
      category_id: d.category_id,
      category_name: d.category_name,
      color_key: d.color_key,
      tags: d.tags ?? '',
      description: d.description ?? '',
      sort_order: d.sort_order,
      like_count: stat?.like_count ?? 0,
      ok_count: stat?.ok_count ?? 0,
      dislike_count: stat?.dislike_count ?? 0,
      my_score: stat?.my_score ?? null,
      my_comment: stat?.my_comment ?? '',
      comments: stat?.comments ?? [],
    };
    const arr = dishesBySlot.get(d.meal_slot_id);
    if (arr) arr.push(item);
    else dishesBySlot.set(d.meal_slot_id, [item]);
  }

  const slotRowMap = new Map(slotRows.map((s) => [`${s.day_of_week}-${s.meal_type}`, s]));
  const slots = createEmptySlots().map((empty) => {
    const row = slotRowMap.get(`${empty.day_of_week}-${empty.meal_type}`);
    if (!row) return empty;
    return {
      id: row.id,
      day_of_week: row.day_of_week,
      meal_type: row.meal_type,
      is_special: row.is_special === 1,
      special_label: row.special_label ?? '',
      note: row.note ?? '',
      dishes: dishesBySlot.get(row.id) ?? [],
    };
  });

  return {
    id: menuRow.id,
    week_start: menuRow.week_start,
    title: menuRow.title ?? '',
    status: menuRow.status,
    note: menuRow.note ?? '',
    published_at: menuRow.published_at,
    updated_at: menuRow.updated_at,
    slots,
  };
}

async function ensureMenuSlots(db: D1Database, menuId: number): Promise<Map<string, number>> {
  const existing = (
    await db
      .prepare('SELECT id, day_of_week, meal_type FROM meal_slots WHERE weekly_menu_id = ?')
      .bind(menuId)
      .all<{ id: number; day_of_week: number; meal_type: MealType }>()
  ).results ?? [];

  const slotMap = new Map<string, number>();
  for (const s of existing) {
    slotMap.set(`${s.day_of_week}-${s.meal_type}`, s.id);
  }

  const inserts: D1PreparedStatement[] = [];
  for (let day = 1; day <= 7; day++) {
    for (const mealType of MEAL_TYPE_ORDER) {
      const key = `${day}-${mealType}`;
      if (!slotMap.has(key)) {
        inserts.push(
          db
            .prepare(
              'INSERT OR IGNORE INTO meal_slots (weekly_menu_id, day_of_week, meal_type, is_special, special_label, note) VALUES (?, ?, ?, 0, \'\', \'\')'
            )
            .bind(menuId, day, mealType)
        );
      }
    }
  }

  if (inserts.length > 0) {
    await db.batch(inserts);
    const refreshed = (
      await db
        .prepare('SELECT id, day_of_week, meal_type FROM meal_slots WHERE weekly_menu_id = ?')
        .bind(menuId)
        .all<{ id: number; day_of_week: number; meal_type: MealType }>()
    ).results ?? [];
    slotMap.clear();
    for (const s of refreshed) {
      slotMap.set(`${s.day_of_week}-${s.meal_type}`, s.id);
    }
  }

  return slotMap;
}

async function loadWishesList(db: D1Database, clientId: string, statusFilter?: string): Promise<Wish[]> {
  const sql = `
    SELECT
      w.id,
      w.dish_name,
      w.category_id,
      c.name AS category_name,
      c.color_key,
      w.reason,
      w.author_name,
      w.is_anonymous,
      w.status,
      w.admin_note,
      w.target_week,
      w.created_at,
      COUNT(wv.client_id) AS vote_count,
      MAX(CASE WHEN wv.client_id = ? THEN 1 ELSE 0 END) AS voted_by_me
    FROM wishes w
    LEFT JOIN categories c ON c.id = w.category_id
    LEFT JOIN wish_votes wv ON wv.wish_id = w.id
    ${statusFilter && statusFilter !== 'all' ? 'WHERE w.status = ?' : ''}
    GROUP BY w.id
    ORDER BY
      CASE w.status WHEN 'open' THEN 0 WHEN 'adopted' THEN 1 ELSE 2 END ASC,
      vote_count DESC,
      w.id DESC
  `;
  const stmt = statusFilter && statusFilter !== 'all'
    ? db.prepare(sql).bind(clientId, statusFilter)
    : db.prepare(sql).bind(clientId);

  const rows = (
    await stmt.all<{
      id: number;
      dish_name: string;
      category_id: number | null;
      category_name: string | null;
      color_key: CategoryColorKey | null;
      reason: string;
      author_name: string;
      is_anonymous: number;
      status: 'open' | 'adopted' | 'declined';
      admin_note: string;
      target_week: string;
      created_at: string;
      vote_count: number;
      voted_by_me: number;
    }>()
  ).results ?? [];

  return rows.map((r) => ({
    ...r,
    author_name: r.is_anonymous ? '匿名成员' : (r.author_name || '团队成员'),
    vote_count: Number(r.vote_count ?? 0),
    voted_by_me: r.voted_by_me === 1,
  }));
}

// ======================= 成员端公开接口 =======================

app.get('/health', (c) => c.json({ ok: true }));

app.get('/bootstrap', async (c) => {
  const today = getTodayCST();
  const queryWeek = c.req.query('week');
  const weekStart = queryWeek && isValidDateStr(queryWeek)
    ? normalizeWeekStart(queryWeek)
    : today.weekStart;
  const clientId = getClientId(c);

  const [categories, rules, categoryGroups, groupRules, menu, publishedRes] = await Promise.all([
    loadCategories(c.env.DB),
    loadRules(c.env.DB),
    loadCategoryGroups(c.env.DB),
    loadGroupRules(c.env.DB),
    loadWeeklyMenu(c.env.DB, weekStart, { publishedOnly: true, clientId }),
    c.env.DB.prepare(
      'SELECT week_start, title, published_at FROM weekly_menus WHERE status = \'published\' ORDER BY week_start DESC LIMIT 24'
    ).all<{ week_start: string; title: string; published_at: string | null }>(),
  ]);

  return c.json({
    week_start: weekStart,
    today_week_start: today.weekStart,
    today_day_of_week: today.dayOfWeek,
    categories,
    rules,
    category_groups: categoryGroups,
    group_rules: groupRules,
    menu,
    published_weeks: publishedRes.results ?? [],
  });
});

app.get('/weeks', async (c) => {
  const res = await c.env.DB.prepare(
    'SELECT week_start, title, status, published_at, updated_at FROM weekly_menus ORDER BY week_start DESC LIMIT 36'
  ).all();
  return c.json({ weeks: res.results ?? [] });
});

app.post('/ratings', async (c) => {
  const clientId = getClientId(c);
  const body = await c.req.json<{
    meal_slot_dish_id?: number;
    score?: number;
    comment?: string;
    author_name?: string;
    is_anonymous?: boolean;
  }>().catch(() => null);

  if (!body || !Number.isInteger(body.meal_slot_dish_id) || ![-1, 0, 1].includes(body.score ?? 99)) {
    return c.json({ error: '评价参数不正确' }, 400);
  }

  const slotDish = await c.env.DB.prepare(
    `SELECT msd.id, msd.dish_id, wm.week_start
     FROM meal_slot_dishes msd
     JOIN meal_slots ms ON ms.id = msd.meal_slot_id
     JOIN weekly_menus wm ON wm.id = ms.weekly_menu_id
     WHERE msd.id = ? AND wm.status = 'published'`
  )
    .bind(body.meal_slot_dish_id)
    .first<{ id: number; dish_id: number; week_start: string }>();

  if (!slotDish) {
    return c.json({ error: '未找到对应的已发布菜品' }, 404);
  }

  const comment = (body.comment ?? '').trim().slice(0, 200);
  const isAnonymous = body.is_anonymous === false ? 0 : 1;
  const authorName = isAnonymous ? '' : (body.author_name ?? '').trim().slice(0, 20);

  await c.env.DB.prepare(
    `INSERT INTO dish_ratings (meal_slot_dish_id, dish_id, week_start, client_id, score, comment, author_name, is_anonymous, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+8 hours'))
     ON CONFLICT(meal_slot_dish_id, client_id) DO UPDATE SET
       score = excluded.score,
       comment = excluded.comment,
       author_name = excluded.author_name,
       is_anonymous = excluded.is_anonymous,
       updated_at = datetime('now', '+8 hours')`
  )
    .bind(slotDish.id, slotDish.dish_id, slotDish.week_start, clientId, body.score, comment, authorName, isAnonymous)
    .run();

  // 返回该菜品最新汇总与当前用户评价
  const ratings = (
    await c.env.DB.prepare(
      'SELECT id, client_id, score, comment, author_name, is_anonymous, created_at, updated_at FROM dish_ratings WHERE meal_slot_dish_id = ? ORDER BY updated_at DESC, id DESC'
    )
      .bind(slotDish.id)
      .all<{
        id: number;
        client_id: string;
        score: RatingScore;
        comment: string;
        author_name: string;
        is_anonymous: number;
        created_at: string;
        updated_at: string;
      }>()
  ).results ?? [];

  let like_count = 0;
  let ok_count = 0;
  let dislike_count = 0;
  let my_score: RatingScore | null = null;
  let my_comment = '';
  const comments: DishComment[] = [];

  for (const r of ratings) {
    if (r.score === 1) like_count++;
    else if (r.score === 0) ok_count++;
    else dislike_count++;
    if (r.client_id === clientId) {
      my_score = r.score;
      my_comment = r.comment ?? '';
    }
    if (r.comment && r.comment.trim()) {
      comments.push({
        id: r.id,
        score: r.score,
        comment: r.comment,
        author_name: r.is_anonymous ? '匿名成员' : (r.author_name || '团队成员'),
        is_anonymous: r.is_anonymous,
        created_at: r.created_at,
        updated_at: r.updated_at,
      });
    }
  }

  return c.json({ ok: true, meal_slot_dish_id: slotDish.id, like_count, ok_count, dislike_count, my_score, my_comment, comments });
});

app.get('/wishes', async (c) => {
  const clientId = getClientId(c);
  const status = c.req.query('status');
  const wishes = await loadWishesList(c.env.DB, clientId, status);
  return c.json({ wishes });
});

app.post('/wishes', async (c) => {
  const clientId = getClientId(c);
  const body = await c.req.json<{
    dish_name?: string;
    category_id?: number | null;
    reason?: string;
    author_name?: string;
    is_anonymous?: boolean;
    target_week?: string;
  }>().catch(() => null);

  const dishName = (body?.dish_name ?? '').trim().slice(0, 40);
  if (!dishName) {
    return c.json({ error: '请填写想吃的菜名' }, 400);
  }

  const categoryId = body?.category_id && Number.isInteger(body.category_id) ? body.category_id : null;
  const reason = (body?.reason ?? '').trim().slice(0, 160);
  const isAnonymous = body?.is_anonymous ? 1 : 0;
  const authorName = isAnonymous ? '' : (body?.author_name ?? '').trim().slice(0, 20);
  const today = getTodayCST();
  const targetWeek = body?.target_week && isValidDateStr(body.target_week)
    ? normalizeWeekStart(body.target_week)
    : addDays(today.weekStart, 7);

  const insert = await c.env.DB.prepare(
    `INSERT INTO wishes (dish_name, category_id, reason, author_name, is_anonymous, client_id, status, target_week)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
  )
    .bind(dishName, categoryId, reason, authorName, isAnonymous, clientId, targetWeek)
    .run();

  const wishId = Number(insert.meta.last_row_id);
  if (wishId) {
    await c.env.DB.prepare('INSERT OR IGNORE INTO wish_votes (wish_id, client_id) VALUES (?, ?)')
      .bind(wishId, clientId)
      .run();
  }

  const wishes = await loadWishesList(c.env.DB, clientId);
  return c.json({ ok: true, id: wishId, wishes }, 201);
});

app.post('/wishes/:id/vote', async (c) => {
  const clientId = getClientId(c);
  const wishId = Number(c.req.param('id'));
  if (!Number.isInteger(wishId) || wishId <= 0) {
    return c.json({ error: '无效的许愿 ID' }, 400);
  }

  const existingWish = await c.env.DB.prepare('SELECT id FROM wishes WHERE id = ?').bind(wishId).first();
  if (!existingWish) {
    return c.json({ error: '该许愿不存在' }, 404);
  }

  const existingVote = await c.env.DB.prepare('SELECT 1 FROM wish_votes WHERE wish_id = ? AND client_id = ?')
    .bind(wishId, clientId)
    .first();

  let voted_by_me = false;
  if (existingVote) {
    await c.env.DB.prepare('DELETE FROM wish_votes WHERE wish_id = ? AND client_id = ?')
      .bind(wishId, clientId)
      .run();
    voted_by_me = false;
  } else {
    await c.env.DB.prepare('INSERT OR IGNORE INTO wish_votes (wish_id, client_id) VALUES (?, ?)')
      .bind(wishId, clientId)
      .run();
    voted_by_me = true;
  }

  const countRow = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM wish_votes WHERE wish_id = ?')
    .bind(wishId)
    .first<{ cnt: number }>();

  return c.json({ ok: true, wish_id: wishId, voted_by_me, vote_count: Number(countRow?.cnt ?? 0) });
});

app.get('/feedbacks', async (c) => {
  const status = c.req.query('status');
  const topic = c.req.query('topic');
  const clauses: string[] = [];
  const binds: string[] = [];

  if (status && (status === 'open' || status === 'resolved')) {
    clauses.push('status = ?');
    binds.push(status);
  }
  if (topic && topic !== '全部') {
    clauses.push('topic = ?');
    binds.push(topic);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const sql = `
    SELECT id, week_start, topic, content, author_name, is_anonymous, status, admin_reply, replied_at, created_at
    FROM feedbacks
    ${where}
    ORDER BY id DESC
    LIMIT 100
  `;
  const rows = (await c.env.DB.prepare(sql).bind(...binds).all<Feedback>()).results ?? [];
  const feedbacks = rows.map((r) => ({
    ...r,
    author_name: r.is_anonymous ? '匿名成员' : (r.author_name || '团队成员'),
  }));
  return c.json({ feedbacks });
});

app.post('/feedbacks', async (c) => {
  const clientId = getClientId(c);
  const body = await c.req.json<{
    week_start?: string;
    topic?: string;
    content?: string;
    author_name?: string;
    is_anonymous?: boolean;
  }>().catch(() => null);

  const content = (body?.content ?? '').trim().slice(0, 500);
  if (!content) {
    return c.json({ error: '请填写意见或建议内容' }, 400);
  }

  const today = getTodayCST();
  const weekStart = body?.week_start && isValidDateStr(body.week_start)
    ? normalizeWeekStart(body.week_start)
    : today.weekStart;
  const topic = (body?.topic ?? '口味').trim().slice(0, 20) || '其他';
  const isAnonymous = body?.is_anonymous === false ? 0 : 1;
  const authorName = isAnonymous ? '' : (body?.author_name ?? '').trim().slice(0, 20);

  const insert = await c.env.DB.prepare(
    `INSERT INTO feedbacks (week_start, topic, content, author_name, is_anonymous, client_id, status)
     VALUES (?, ?, ?, ?, ?, ?, 'open')`
  )
    .bind(weekStart, topic, content, authorName, isAnonymous, clientId)
    .run();

  const feedback = await c.env.DB.prepare(
    'SELECT id, week_start, topic, content, author_name, is_anonymous, status, admin_reply, replied_at, created_at FROM feedbacks WHERE id = ?'
  )
    .bind(insert.meta.last_row_id)
    .first<Feedback>();

  return c.json(
    {
      ok: true,
      feedback: feedback
        ? { ...feedback, author_name: feedback.is_anonymous ? '匿名成员' : (feedback.author_name || '团队成员') }
        : null,
    },
    201
  );
});

// ======================= 管理员鉴权接口 =======================

app.get('/auth/me', async (c) => {
  const isAdmin = await isAdminAuthenticated(c);
  return c.json({ isAdmin });
});

app.post('/auth/login', async (c) => {
  const authState = await getAdminAuthState(c.env.DB);
  if (!authState.passcodeHash && !getEffectivePasscode(c.env)) {
    return c.json({ error: '服务端未配置 ADMIN_PASSCODE 环境变量' }, 500);
  }

  const body = await c.req.json<{ passcode?: string }>().catch(() => null);
  const provided = (body?.passcode ?? '').trim();

  if (!provided || !(await verifyCurrentPasscode(provided, c.env, authState.passcodeHash))) {
    return c.json({ error: '口令不正确，请重试' }, 401);
  }

  const token = await signAdminToken(getAuthSecret(c.env), authState.tokenVersion);
  c.header('Set-Cookie', buildAdminCookieHeader(token, c.req.url));
  return c.json({ ok: true, isAdmin: true });
});

app.post('/auth/logout', (c) => {
  c.header('Set-Cookie', buildClearAdminCookieHeader(c.req.url));
  return c.json({ ok: true, isAdmin: false });
});

// ======================= 管理员受保护接口 =======================

app.use('/admin/*', async (c, next) => {
  const ok = await isAdminAuthenticated(c);
  if (!ok) {
    return c.json({ error: '请先输入管理员口令登录' }, 401);
  }
  await next();
});

app.get('/admin/passcode', async (c) => {
  const authState = await getAdminAuthState(c.env.DB);
  return c.json({
    is_custom: authState.passcodeHash !== null,
    updated_at: authState.passcodeUpdatedAt,
  });
});

app.put('/admin/passcode', async (c) => {
  const body = await c.req
    .json<{ current_passcode?: string; new_passcode?: string }>()
    .catch(() => null);

  const currentPasscode = (body?.current_passcode ?? '').trim();
  const newPasscode = (body?.new_passcode ?? '').trim();

  if (!currentPasscode) {
    return c.json({ error: '请输入当前口令' }, 400);
  }
  if (newPasscode.length < 4 || newPasscode.length > 64) {
    return c.json({ error: '新口令长度需在 4～64 个字符之间' }, 400);
  }

  const authState = await getAdminAuthState(c.env.DB);
  const validCurrent = await verifyCurrentPasscode(currentPasscode, c.env, authState.passcodeHash);
  if (!validCurrent) {
    return c.json({ error: '当前口令不正确，请核对后重试' }, 400);
  }

  const newHash = await hashPasscode(newPasscode);
  const newVersion = generateTokenVersion();

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now', '+8 hours'))
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = datetime('now', '+8 hours')`
    ).bind(SETTING_PASSCODE_HASH, newHash),
    c.env.DB.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now', '+8 hours'))
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = datetime('now', '+8 hours')`
    ).bind(SETTING_TOKEN_VERSION, newVersion),
  ]);

  const updated = await getAdminAuthState(c.env.DB);
  const freshToken = await signAdminToken(getAuthSecret(c.env), newVersion);
  c.header('Set-Cookie', buildAdminCookieHeader(freshToken, c.req.url));

  return c.json({
    ok: true,
    is_custom: true,
    updated_at: updated.passcodeUpdatedAt,
  });
});

app.get('/admin/menus/:weekStart', async (c) => {
  const rawWeek = c.req.param('weekStart');
  if (!isValidDateStr(rawWeek)) {
    return c.json({ error: '无效的周日期格式' }, 400);
  }
  const weekStart = normalizeWeekStart(rawWeek);
  const [categories, rules, categoryGroups, groupRules, menu] = await Promise.all([
    loadCategories(c.env.DB),
    loadRules(c.env.DB),
    loadCategoryGroups(c.env.DB),
    loadGroupRules(c.env.DB),
    loadWeeklyMenu(c.env.DB, weekStart, { publishedOnly: false }),
  ]);

  const effectiveMenu: WeeklyMenu = menu ?? {
    id: null,
    week_start: weekStart,
    title: '',
    status: 'draft',
    note: '',
    published_at: null,
    updated_at: null,
    slots: createEmptySlots(),
  };

  const validation = validateWeeklyMenu(effectiveMenu.slots, rules, categories, categoryGroups, groupRules);
  return c.json({
    menu: effectiveMenu,
    validation,
    categories,
    rules,
    category_groups: categoryGroups,
    group_rules: groupRules,
  });
});

app.put('/admin/menus/:weekStart', async (c) => {
  const rawWeek = c.req.param('weekStart');
  if (!isValidDateStr(rawWeek)) {
    return c.json({ error: '无效的周日期格式' }, 400);
  }
  const weekStart = normalizeWeekStart(rawWeek);
  const body = await c.req.json<AdminMenuDraftInput>().catch(() => null);
  if (!body || !Array.isArray(body.slots)) {
    return c.json({ error: '草稿数据格式不正确' }, 400);
  }

  const title = (body.title ?? '').trim().slice(0, 60);
  const note = (body.note ?? '').trim().slice(0, 400);

  await c.env.DB.prepare(
    `INSERT INTO weekly_menus (week_start, title, status, note, updated_at)
     VALUES (?, ?, 'draft', ?, datetime('now', '+8 hours'))
     ON CONFLICT(week_start) DO UPDATE SET
       title = excluded.title,
       note = excluded.note,
       updated_at = datetime('now', '+8 hours')`
  )
    .bind(weekStart, title, note)
    .run();

  const menuRow = await c.env.DB.prepare('SELECT id FROM weekly_menus WHERE week_start = ?')
    .bind(weekStart)
    .first<{ id: number }>();

  if (!menuRow) {
    return c.json({ error: '保存草稿失败' }, 500);
  }

  const slotMap = await ensureMenuSlots(c.env.DB, menuRow.id);

  // 只允许插入实际存在的菜品 ID
  const validDishIds = new Set<number>(
    (
      (await c.env.DB.prepare('SELECT id FROM dishes').all<{ id: number }>()).results ?? []
    ).map((d) => d.id)
  );

  // 逐个更新 21 个餐次，尽量保留原有 meal_slot_dish_id 以免丢失已有的菜品评价！
  for (const s of body.slots) {
    if (s.day_of_week < 1 || s.day_of_week > 7 || !VALID_MEAL_TYPES.has(s.meal_type)) continue;
    const slotId = slotMap.get(`${s.day_of_week}-${s.meal_type}`);
    if (!slotId) continue;

    const isSpecial = s.is_special ? 1 : 0;
    const specialLabel = (s.special_label ?? '').trim().slice(0, 40);
    const slotNote = (s.note ?? '').trim().slice(0, 200);

    await c.env.DB.prepare(
      'UPDATE meal_slots SET is_special = ?, special_label = ?, note = ? WHERE id = ?'
    )
      .bind(isSpecial, specialLabel, slotNote, slotId)
      .run();

    const uniqueDishIds: number[] = [];
    const seen = new Set<number>();
    for (const id of s.dish_ids ?? []) {
      if (Number.isInteger(id) && validDishIds.has(id) && !seen.has(id)) {
        seen.add(id);
        uniqueDishIds.push(id);
      }
    }

    const currentRows = (
      await c.env.DB.prepare('SELECT id, dish_id FROM meal_slot_dishes WHERE meal_slot_id = ?')
        .bind(slotId)
        .all<{ id: number; dish_id: number }>()
    ).results ?? [];

    const existingDishIds = new Set(currentRows.map((r) => r.dish_id));
    const stmts: D1PreparedStatement[] = [];

    // 删除被移除的菜品
    for (const cur of currentRows) {
      if (!seen.has(cur.dish_id)) {
        stmts.push(c.env.DB.prepare('DELETE FROM meal_slot_dishes WHERE id = ?').bind(cur.id));
      }
    }

    // 插入新增或更新排序
    uniqueDishIds.forEach((dishId, index) => {
      if (existingDishIds.has(dishId)) {
        stmts.push(
          c.env.DB.prepare('UPDATE meal_slot_dishes SET sort_order = ? WHERE meal_slot_id = ? AND dish_id = ?').bind(
            index + 1,
            slotId,
            dishId
          )
        );
      } else {
        stmts.push(
          c.env.DB.prepare('INSERT INTO meal_slot_dishes (meal_slot_id, dish_id, sort_order) VALUES (?, ?, ?)').bind(
            slotId,
            dishId,
            index + 1
          )
        );
      }
    });

    if (stmts.length > 0) {
      await c.env.DB.batch(stmts);
    }
  }

  const [categories, rules, categoryGroups, groupRules, savedMenu] = await Promise.all([
    loadCategories(c.env.DB),
    loadRules(c.env.DB),
    loadCategoryGroups(c.env.DB),
    loadGroupRules(c.env.DB),
    loadWeeklyMenu(c.env.DB, weekStart, { publishedOnly: false }),
  ]);

  const validation = savedMenu
    ? validateWeeklyMenu(savedMenu.slots, rules, categories, categoryGroups, groupRules)
    : null;
  return c.json({ ok: true, menu: savedMenu, validation });
});

app.post('/admin/menus/:weekStart/publish', async (c) => {
  const rawWeek = c.req.param('weekStart');
  if (!isValidDateStr(rawWeek)) {
    return c.json({ error: '无效的周日期格式' }, 400);
  }
  const weekStart = normalizeWeekStart(rawWeek);
  const [categories, rules, categoryGroups, groupRules, menu] = await Promise.all([
    loadCategories(c.env.DB),
    loadRules(c.env.DB),
    loadCategoryGroups(c.env.DB),
    loadGroupRules(c.env.DB),
    loadWeeklyMenu(c.env.DB, weekStart, { publishedOnly: false }),
  ]);

  if (!menu) {
    return c.json({ error: '请先保存本周草稿后再发布' }, 400);
  }

  const validation = validateWeeklyMenu(menu.slots, rules, categories, categoryGroups, groupRules);
  if (!validation.valid) {
    return c.json(
      {
        error: `还有 ${validation.invalid_count} 个餐次未满足配比要求，请补充调整或标记为「特殊餐食」后再发布`,
        validation,
      },
      422
    );
  }

  await c.env.DB.prepare(
    `UPDATE weekly_menus
     SET status = 'published', published_at = datetime('now', '+8 hours'), updated_at = datetime('now', '+8 hours')
     WHERE week_start = ?`
  )
    .bind(weekStart)
    .run();

  const updated = await loadWeeklyMenu(c.env.DB, weekStart, { publishedOnly: false });
  return c.json({ ok: true, menu: updated, validation });
});

app.post('/admin/menus/:weekStart/unpublish', async (c) => {
  const rawWeek = c.req.param('weekStart');
  if (!isValidDateStr(rawWeek)) {
    return c.json({ error: '无效的周日期格式' }, 400);
  }
  const weekStart = normalizeWeekStart(rawWeek);
  await c.env.DB.prepare(
    `UPDATE weekly_menus SET status = 'draft', updated_at = datetime('now', '+8 hours') WHERE week_start = ?`
  )
    .bind(weekStart)
    .run();
  const updated = await loadWeeklyMenu(c.env.DB, weekStart, { publishedOnly: false });
  return c.json({ ok: true, menu: updated });
});

// ---- 菜品库 CRUD ----

app.get('/admin/dishes', async (c) => {
  const includeArchived = c.req.query('includeArchived') === '1';
  const rows = (
    await c.env.DB.prepare(
      `SELECT
         d.id,
         d.name,
         d.category_id,
         c.name AS category_name,
         c.color_key,
         d.tags,
         d.description,
         d.is_archived,
         d.created_at,
         COALESCE(SUM(CASE WHEN dr.score = 1 THEN 1 ELSE 0 END), 0) AS like_count,
         COALESCE(SUM(CASE WHEN dr.score = 0 THEN 1 ELSE 0 END), 0) AS ok_count,
         COALESCE(SUM(CASE WHEN dr.score = -1 THEN 1 ELSE 0 END), 0) AS dislike_count,
         COUNT(dr.id) AS total_ratings
       FROM dishes d
       JOIN categories c ON c.id = d.category_id
       LEFT JOIN dish_ratings dr ON dr.dish_id = d.id
       ${includeArchived ? '' : 'WHERE d.is_archived = 0'}
       GROUP BY d.id
       ORDER BY d.is_archived ASC, c.sort_order ASC, d.id DESC`
    ).all()
  ).results ?? [];

  return c.json({ dishes: rows });
});

app.post('/admin/dishes', async (c) => {
  const body = await c.req.json<{
    name?: string;
    category_id?: number;
    tags?: string;
    description?: string;
  }>().catch(() => null);

  const name = (body?.name ?? '').trim().slice(0, 40);
  if (!name) return c.json({ error: '请输入菜品名称' }, 400);
  if (!body?.category_id || !Number.isInteger(body.category_id)) {
    return c.json({ error: '请选择菜品分类' }, 400);
  }

  const cat = await c.env.DB.prepare('SELECT id FROM categories WHERE id = ?').bind(body.category_id).first();
  if (!cat) return c.json({ error: '所选分类不存在' }, 400);

  const tags = (body.tags ?? '').trim().slice(0, 80);
  const description = (body.description ?? '').trim().slice(0, 200);

  const res = await c.env.DB.prepare(
    'INSERT INTO dishes (name, category_id, tags, description, is_archived) VALUES (?, ?, ?, ?, 0)'
  )
    .bind(name, body.category_id, tags, description)
    .run();

  const dish = await c.env.DB.prepare(
    `SELECT d.id, d.name, d.category_id, c.name AS category_name, c.color_key, d.tags, d.description, d.is_archived, d.created_at
     FROM dishes d JOIN categories c ON c.id = d.category_id WHERE d.id = ?`
  )
    .bind(res.meta.last_row_id)
    .first();

  return c.json({ ok: true, dish }, 201);
});

app.put('/admin/dishes/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: '无效的菜品 ID' }, 400);

  const body = await c.req.json<{
    name?: string;
    category_id?: number;
    tags?: string;
    description?: string;
    is_archived?: number;
  }>().catch(() => null);

  const name = (body?.name ?? '').trim().slice(0, 40);
  if (!name) return c.json({ error: '请输入菜品名称' }, 400);
  if (!body?.category_id || !Number.isInteger(body.category_id)) {
    return c.json({ error: '请选择菜品分类' }, 400);
  }

  const tags = (body.tags ?? '').trim().slice(0, 80);
  const description = (body.description ?? '').trim().slice(0, 200);
  const isArchived = body.is_archived ? 1 : 0;

  await c.env.DB.prepare(
    'UPDATE dishes SET name = ?, category_id = ?, tags = ?, description = ?, is_archived = ? WHERE id = ?'
  )
    .bind(name, body.category_id, tags, description, isArchived, id)
    .run();

  const dish = await c.env.DB.prepare(
    `SELECT d.id, d.name, d.category_id, c.name AS category_name, c.color_key, d.tags, d.description, d.is_archived, d.created_at
     FROM dishes d JOIN categories c ON c.id = d.category_id WHERE d.id = ?`
  )
    .bind(id)
    .first();

  return c.json({ ok: true, dish });
});

app.delete('/admin/dishes/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: '无效的菜品 ID' }, 400);

  const refCount = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM meal_slot_dishes WHERE dish_id = ?')
    .bind(id)
    .first<{ cnt: number }>();

  if ((refCount?.cnt ?? 0) > 0) {
    await c.env.DB.prepare('UPDATE dishes SET is_archived = 1 WHERE id = ?').bind(id).run();
    return c.json({ ok: true, archived: true, message: '该菜品已在历史食谱中使用，已自动归档（不再出现在选菜列表）' });
  }

  await c.env.DB.prepare('DELETE FROM dishes WHERE id = ?').bind(id).run();
  return c.json({ ok: true, archived: false, message: '已删除菜品' });
});

// ---- 分类与配比规则管理 ----

app.get('/admin/categories', async (c) => {
  const categories = await loadCategories(c.env.DB);
  return c.json({ categories });
});

app.post('/admin/categories', async (c) => {
  const body = await c.req.json<{
    name?: string;
    color_key?: CategoryColorKey;
    sort_order?: number;
  }>().catch(() => null);

  const name = (body?.name ?? '').trim().slice(0, 20);
  if (!name) return c.json({ error: '请输入分类名称' }, 400);

  const colorKey: CategoryColorKey = body?.color_key && VALID_COLORS.has(body.color_key) ? body.color_key : 'sage';
  const maxOrder = await c.env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM categories').first<{
    max_order: number;
  }>();
  const sortOrder = Number.isInteger(body?.sort_order) ? (body!.sort_order as number) : (maxOrder?.max_order ?? 0) + 1;

  try {
    const res = await c.env.DB.prepare(
      'INSERT INTO categories (name, color_key, sort_order) VALUES (?, ?, ?)'
    )
      .bind(name, colorKey, sortOrder)
      .run();

    const categoryId = Number(res.meta.last_row_id);
    // 自动补齐早中晚 3 条默认区间规则（不限制）
    await c.env.DB.batch(
      MEAL_TYPE_ORDER.map((mt) =>
        c.env.DB.prepare(
          'INSERT OR IGNORE INTO meal_rules (meal_type, category_id, min_count, max_count) VALUES (?, ?, 0, NULL)'
        ).bind(mt, categoryId)
      )
    );

    const [categories, rules] = await Promise.all([loadCategories(c.env.DB), loadRules(c.env.DB)]);
    return c.json({ ok: true, id: categoryId, categories, rules }, 201);
  } catch {
    return c.json({ error: `分类「${name}」已存在，请换一个名称` }, 409);
  }
});

app.put('/admin/categories/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: '无效的分类 ID' }, 400);

  const body = await c.req.json<{
    name?: string;
    color_key?: CategoryColorKey;
    sort_order?: number;
  }>().catch(() => null);

  const name = (body?.name ?? '').trim().slice(0, 20);
  if (!name) return c.json({ error: '请输入分类名称' }, 400);
  const colorKey: CategoryColorKey = body?.color_key && VALID_COLORS.has(body.color_key) ? body.color_key : 'sage';
  const sortOrder = Number.isInteger(body?.sort_order) ? (body!.sort_order as number) : 0;

  try {
    await c.env.DB.prepare('UPDATE categories SET name = ?, color_key = ?, sort_order = ? WHERE id = ?')
      .bind(name, colorKey, sortOrder, id)
      .run();
    const categories = await loadCategories(c.env.DB);
    return c.json({ ok: true, categories });
  } catch {
    return c.json({ error: `分类名称「${name}」与其他分类重复` }, 409);
  }
});

app.delete('/admin/categories/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: '无效的分类 ID' }, 400);

  const dishCount = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM dishes WHERE category_id = ?')
    .bind(id)
    .first<{ cnt: number }>();

  if ((dishCount?.cnt ?? 0) > 0) {
    return c.json({ error: `该分类下还有 ${dishCount!.cnt} 道菜品，请先调整它们的分类或删除后再操作` }, 400);
  }

  await c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
  const [categories, rules] = await Promise.all([loadCategories(c.env.DB), loadRules(c.env.DB)]);
  return c.json({ ok: true, categories, rules });
});

app.put('/admin/rules', async (c) => {
  const body = await c.req
    .json<{ rules?: MealRule[]; group_rules?: MealGroupRule[] }>()
    .catch(() => null);
  if (!body || !Array.isArray(body.rules)) {
    return c.json({ error: '配比规则格式不正确' }, 400);
  }

  const normalizedRules: { meal_type: MealType; category_id: number; min: number; max: number | null }[] = [];
  for (const r of body.rules) {
    if (!VALID_MEAL_TYPES.has(r.meal_type)) {
      return c.json({ error: '无效的餐次类型' }, 400);
    }
    if (!Number.isInteger(r.category_id) || r.category_id <= 0) {
      return c.json({ error: '无效的分类 ID' }, 400);
    }
    const min = Number(r.min_count);
    const max = r.max_count === null || r.max_count === undefined ? null : Number(r.max_count);
    if (!Number.isInteger(min) || min < 0) {
      return c.json({ error: '最少数量必须是不小于 0 的整数' }, 400);
    }
    if (max !== null && (!Number.isInteger(max) || max < min)) {
      return c.json({ error: '最多数量必须大于或等于最少数量（留空表示不限）' }, 400);
    }
    normalizedRules.push({ meal_type: r.meal_type, category_id: r.category_id, min, max });
  }

  const normalizedGroupRules: { meal_type: MealType; group_id: number; min: number; max: number | null }[] = [];
  if (Array.isArray(body.group_rules)) {
    for (const gr of body.group_rules) {
      if (!VALID_MEAL_TYPES.has(gr.meal_type)) {
        return c.json({ error: '无效的餐次类型' }, 400);
      }
      if (!Number.isInteger(gr.group_id) || gr.group_id <= 0) {
        return c.json({ error: '无效的分组 ID' }, 400);
      }
      const min = Number(gr.min_count);
      const max = gr.max_count === null || gr.max_count === undefined ? null : Number(gr.max_count);
      if (!Number.isInteger(min) || min < 0) {
        return c.json({ error: '组合最少数量必须是不小于 0 的整数' }, 400);
      }
      if (max !== null && (!Number.isInteger(max) || max < min)) {
        return c.json({ error: '组合最多数量必须大于或等于最少数量（留空表示不限）' }, 400);
      }
      normalizedGroupRules.push({ meal_type: gr.meal_type, group_id: gr.group_id, min, max });
    }
  }

  // 冲突校验：确保组规则区间与组内各子分类区间存在可行交集
  if (normalizedGroupRules.length > 0) {
    const groups = await loadCategoryGroups(c.env.DB);
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    const ruleMap = new Map(normalizedRules.map((r) => [`${r.meal_type}-${r.category_id}`, r]));

    for (const gr of normalizedGroupRules) {
      const grp = groupMap.get(gr.group_id);
      if (!grp || grp.category_ids.length === 0) continue;

      let sumMin = 0;
      let sumMax = 0;
      let allFiniteMax = true;
      for (const catId of grp.category_ids) {
        const mr = ruleMap.get(`${gr.meal_type}-${catId}`);
        sumMin += mr ? mr.min : 0;
        if (mr && mr.max !== null) {
          sumMax += mr.max;
        } else {
          allFiniteMax = false;
        }
      }

      const mealLabel = MEAL_TYPE_LABELS[gr.meal_type];
      if (gr.max !== null && gr.max < sumMin) {
        return c.json(
          { error: `${mealLabel}「${grp.name}」最多 ${gr.max} 道，但组内分类最少要求合计已有 ${sumMin} 道，无法同时满足` },
          400
        );
      }
      if (allFiniteMax && gr.min > sumMax) {
        return c.json(
          { error: `${mealLabel}「${grp.name}」最少 ${gr.min} 道，但组内分类最多合计只有 ${sumMax} 道，无法同时满足` },
          400
        );
      }
    }
  }

  const stmts: D1PreparedStatement[] = [];
  for (const r of normalizedRules) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO meal_rules (meal_type, category_id, min_count, max_count)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(meal_type, category_id) DO UPDATE SET
           min_count = excluded.min_count,
           max_count = excluded.max_count`
      ).bind(r.meal_type, r.category_id, r.min, r.max)
    );
  }
  for (const gr of normalizedGroupRules) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO meal_group_rules (meal_type, group_id, min_count, max_count)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(meal_type, group_id) DO UPDATE SET
           min_count = excluded.min_count,
           max_count = excluded.max_count`
      ).bind(gr.meal_type, gr.group_id, gr.min, gr.max)
    );
  }

  if (stmts.length > 0) {
    await c.env.DB.batch(stmts);
  }

  const [rules, groupRules] = await Promise.all([
    loadRules(c.env.DB),
    loadGroupRules(c.env.DB),
  ]);
  return c.json({ ok: true, rules, group_rules: groupRules });
});

// ---- 反馈看板与处理接口 ----

app.get('/admin/analytics', async (c) => {
  const today = getTodayCST();
  const range = c.req.query('range') === '4weeks' ? '4weeks' : 'week';
  const queryWeek = c.req.query('week');
  const weekStart = queryWeek && isValidDateStr(queryWeek) ? normalizeWeekStart(queryWeek) : today.weekStart;
  const sinceWeek = range === '4weeks' ? addDays(weekStart, -21) : weekStart;

  const ratingsRows = (
    await c.env.DB.prepare(
      `SELECT
         dr.dish_id,
         d.name,
         d.category_id,
         c.name AS category_name,
         c.color_key,
         dr.score,
         dr.comment,
         dr.author_name,
         dr.is_anonymous,
         dr.week_start,
         dr.created_at
       FROM dish_ratings dr
       JOIN dishes d ON d.id = dr.dish_id
       JOIN categories c ON c.id = d.category_id
       WHERE dr.week_start >= ? AND dr.week_start <= ?
       ORDER BY dr.updated_at DESC, dr.id DESC`
    )
      .bind(sinceWeek, weekStart)
      .all<{
        dish_id: number;
        name: string;
        category_id: number;
        category_name: string;
        color_key: CategoryColorKey;
        score: RatingScore;
        comment: string;
        author_name: string;
        is_anonymous: number;
        week_start: string;
        created_at: string;
      }>()
  ).results ?? [];

  let likeTotal = 0;
  let okTotal = 0;
  let dislikeTotal = 0;
  const dishMap = new Map<number, DishAnalyticsItem>();

  for (const r of ratingsRows) {
    if (r.score === 1) likeTotal++;
    else if (r.score === 0) okTotal++;
    else dislikeTotal++;

    let item = dishMap.get(r.dish_id);
    if (!item) {
      item = {
        dish_id: r.dish_id,
        name: r.name,
        category_id: r.category_id,
        category_name: r.category_name,
        color_key: r.color_key,
        like_count: 0,
        ok_count: 0,
        dislike_count: 0,
        total_ratings: 0,
        score_rate: 0,
        recent_comments: [],
      };
      dishMap.set(r.dish_id, item);
    }
    item.total_ratings++;
    if (r.score === 1) item.like_count++;
    else if (r.score === 0) item.ok_count++;
    else item.dislike_count++;

    if (r.comment && r.comment.trim() && item.recent_comments.length < 5) {
      item.recent_comments.push({
        score: r.score,
        comment: r.comment,
        author_name: r.is_anonymous ? '匿名成员' : (r.author_name || '团队成员'),
        is_anonymous: r.is_anonymous,
        week_start: r.week_start,
        created_at: r.created_at,
      });
    }
  }

  const allItems = [...dishMap.values()].map((i) => ({
    ...i,
    score_rate: i.total_ratings > 0 ? Math.round((i.like_count / i.total_ratings) * 100) : 0,
  }));

  const top_liked = [...allItems]
    .filter((i) => i.like_count > 0)
    .sort((a, b) => b.like_count - a.like_count || b.score_rate - a.score_rate)
    .slice(0, 8);

  const top_disliked = [...allItems]
    .filter((i) => i.dislike_count > 0)
    .sort((a, b) => b.dislike_count - a.dislike_count || a.score_rate - b.score_rate)
    .slice(0, 8);

  const [wishes, feedbacksRes, openWishCount, openFeedbackCount] = await Promise.all([
    loadWishesList(c.env.DB, 'admin-view'),
    c.env.DB.prepare(
      'SELECT id, week_start, topic, content, author_name, is_anonymous, status, admin_reply, replied_at, created_at FROM feedbacks ORDER BY CASE status WHEN \'open\' THEN 0 ELSE 1 END, id DESC LIMIT 30'
    ).all<Feedback>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM wishes WHERE status = \'open\'').first<{ cnt: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM feedbacks WHERE status = \'open\'').first<{ cnt: number }>(),
  ]);

  return c.json({
    range,
    week_start: weekStart,
    since_week: sinceWeek,
    summary: {
      total_ratings: ratingsRows.length,
      like_count: likeTotal,
      ok_count: okTotal,
      dislike_count: dislikeTotal,
      open_wishes: Number(openWishCount?.cnt ?? 0),
      open_feedbacks: Number(openFeedbackCount?.cnt ?? 0),
    },
    top_liked,
    top_disliked,
    top_wishes: wishes.slice(0, 12),
    recent_feedbacks: (feedbacksRes.results ?? []).map((f) => ({
      ...f,
      author_name: f.is_anonymous ? '匿名成员' : (f.author_name || '团队成员'),
    })),
  });
});

app.patch('/admin/wishes/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: '无效的许愿 ID' }, 400);

  const body = await c.req.json<{
    status?: 'open' | 'adopted' | 'declined';
    admin_note?: string;
    addToDishes?: boolean;
    category_id?: number;
  }>().catch(() => null);

  const wish = await c.env.DB.prepare('SELECT id, dish_name, category_id, reason FROM wishes WHERE id = ?')
    .bind(id)
    .first<{ id: number; dish_name: string; category_id: number | null; reason: string }>();

  if (!wish) return c.json({ error: '未找到该许愿' }, 404);

  const status = body?.status && ['open', 'adopted', 'declined'].includes(body.status) ? body.status : 'adopted';
  const adminNote = (body?.admin_note ?? '').trim().slice(0, 160);

  await c.env.DB.prepare('UPDATE wishes SET status = ?, admin_note = ? WHERE id = ?')
    .bind(status, adminNote, id)
    .run();

  let addedDish = null;
  if (body?.addToDishes) {
    const fallbackCat = await c.env.DB.prepare('SELECT id FROM categories ORDER BY sort_order ASC, id ASC LIMIT 1').first<{
      id: number;
    }>();
    const catId = body.category_id ?? wish.category_id ?? fallbackCat?.id;
    if (catId) {
      const existingDish = await c.env.DB.prepare('SELECT id, name FROM dishes WHERE name = ? AND is_archived = 0')
        .bind(wish.dish_name)
        .first<{ id: number; name: string }>();
      if (!existingDish) {
        const inserted = await c.env.DB.prepare(
          'INSERT INTO dishes (name, category_id, tags, description, is_archived) VALUES (?, ?, ?, ?, 0)'
        )
          .bind(wish.dish_name, catId, '许愿采纳', wish.reason)
          .run();
        addedDish = { id: Number(inserted.meta.last_row_id), name: wish.dish_name, category_id: catId };
      } else {
        addedDish = existingDish;
      }
    }
  }

  return c.json({ ok: true, id, status, admin_note: adminNote, addedDish });
});

app.patch('/admin/feedbacks/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: '无效的意见 ID' }, 400);

  const body = await c.req.json<{
    status?: 'open' | 'resolved';
    admin_reply?: string;
  }>().catch(() => null);

  const status = body?.status === 'open' ? 'open' : 'resolved';
  const adminReply = (body?.admin_reply ?? '').trim().slice(0, 400);

  await c.env.DB.prepare(
    `UPDATE feedbacks
     SET status = ?,
         admin_reply = ?,
         replied_at = CASE WHEN ? != '' THEN datetime('now', '+8 hours') ELSE replied_at END
     WHERE id = ?`
  )
    .bind(status, adminReply, adminReply, id)
    .run();

  const updated = await c.env.DB.prepare(
    'SELECT id, week_start, topic, content, author_name, is_anonymous, status, admin_reply, replied_at, created_at FROM feedbacks WHERE id = ?'
  )
    .bind(id)
    .first<Feedback>();

  return c.json({
    ok: true,
    feedback: updated
      ? { ...updated, author_name: updated.is_anonymous ? '匿名成员' : (updated.author_name || '团队成员') }
      : null,
  });
});

export const onRequest = handle(app);
