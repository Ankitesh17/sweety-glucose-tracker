export const slots = ['Morning (fasting)', 'After breakfast', 'After lunch', 'After dinner'];

export function dateInZone(timeZone, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = type => parts.find(item => item.type === type).value;
  return [part('year').padStart(4, '0'), part('month'), part('day')].join('-');
}

export function dateError(date, today) {
  if (typeof date !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ||
      date.startsWith('0000') || Number.isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) {
    return 'Please enter a valid date.';
  }
  if (date > today) return 'Date cannot be in the future.';
}

export function readingError({ date, slot, value }, today) {
  if (value === '' || value === null || value === undefined) return 'Please enter a glucose value.';
  if (!Number.isInteger(value) || value < 40 || value > 600) {
    return 'Value must be a whole number between 40 and 600 mg/dl.';
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots.length) return 'Please select a time slot.';
  return dateError(date, today);
}

export function reportRanges(date) {
  const monthStart = date.slice(0, 7) + '-01';
  const end = new Date(monthStart);
  end.setUTCDate(0);
  const prevEnd = end.toISOString().slice(0, 10);
  // PostgreSQL represents the year before 0001 as 1 BC.
  const earliestMonth = monthStart === '0001-01-01';
  return {
    daily: { from: date, to: date },
    monthToDate: { from: monthStart, to: date },
    monthly: earliestMonth ? { from: null, to: null } : { from: prevEnd.slice(0, 7) + '-01', to: prevEnd },
  };
}
