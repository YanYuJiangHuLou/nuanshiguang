export function addDaysLocal(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}/${d}`;
}

export function formatMonthDayCN(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}月${d}日`;
}

export function formatWeekRangeLabel(weekStart: string): string {
  const end = addDaysLocal(weekStart, 6);
  return `${formatMonthDayCN(weekStart)} - ${formatMonthDayCN(end)}`;
}

export function getRelativeWeekBadge(weekStart: string, todayWeekStart: string): string {
  const [y1, m1, d1] = weekStart.split('-').map(Number);
  const [y2, m2, d2] = todayWeekStart.split('-').map(Number);
  const diffDays = Math.round(
    (Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return '本周';
  if (diffDays === 7) return '下周';
  if (diffDays === -7) return '上周';
  return '';
}

export function formatDateTimeShort(isoLike: string | null | undefined): string {
  if (!isoLike) return '';
  const match = isoLike.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!match) return isoLike;
  return `${Number(match[2])}月${Number(match[3])}日 ${match[4]}:${match[5]}`;
}
