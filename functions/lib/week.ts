// 基于东八区（UTC+8）计算周一日期，避免凌晨时段 UTC 偏移导致周数错误

const CST_OFFSET_MS = 8 * 60 * 60 * 1000;

export function getTodayCST(): { dateStr: string; dayOfWeek: number; weekStart: string } {
  const nowCst = new Date(Date.now() + CST_OFFSET_MS);
  const year = nowCst.getUTCFullYear();
  const month = nowCst.getUTCMonth() + 1;
  const day = nowCst.getUTCDate();
  const jsDay = nowCst.getUTCDay(); // 0=周日..6=周六
  const dayOfWeek = jsDay === 0 ? 7 : jsDay;

  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const weekStart = addDays(dateStr, -(dayOfWeek - 1));
  return { dateStr, dayOfWeek, weekStart };
}

export function isValidDateStr(str: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(str);
}

export function normalizeWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay();
  const dayOfWeek = jsDay === 0 ? 7 : jsDay;
  dt.setUTCDate(dt.getUTCDate() - (dayOfWeek - 1));
  return formatUtcDate(dt);
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
