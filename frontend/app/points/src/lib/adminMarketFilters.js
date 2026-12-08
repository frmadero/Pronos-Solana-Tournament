export function formatAdminMarketDate(iso, { timeZone, timeOnly = false } = {}) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('es-MX', {
    ...(timeOnly ? {} : { day: '2-digit', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
    ...(timeZone ? { hourCycle: 'h23' } : {}),
  });
}
