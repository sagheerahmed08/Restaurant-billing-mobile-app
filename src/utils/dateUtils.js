
const parseLocalYmd = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt;
};

export const getStartAndEndDatesForFilter = (filterType, customValues = {}) => {
  let startDate, endDate;
  const now = new Date();

  switch (filterType) {
    case 'today':
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      break;
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      startDate = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0, 0);
      endDate = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59, 999);
      break;
    }
    // Rolling windows that include today, as the Reports date filter expects.
    case 'last7':
    case 'last30': {
      const days = filterType === 'last7' ? 7 : 30;
      const from = new Date(now);
      from.setDate(from.getDate() - (days - 1));
      startDate = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 0, 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      break;
    }
    case 'week': {
      const currentDay = now.getDay();
      const diff = now.getDate() - currentDay + (currentDay === 0 ? -6 : 1); 
      const firstDayOfWeek = new Date(new Date(now).setDate(diff));
      startDate = new Date(firstDayOfWeek.setHours(0, 0, 0, 0));
      const lastDayOfWeek = new Date(firstDayOfWeek);
      lastDayOfWeek.setDate(firstDayOfWeek.getDate() + 6);
      endDate = new Date(lastDayOfWeek.setHours(23, 59, 59, 999));
      break;
    }
    case 'month':
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      break;
    case 'customDate': {
      const parsed = parseLocalYmd(customValues?.customDate);
      if (!parsed) {
        startDate = null;
        endDate = null;
      } else {
        startDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
        endDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 23, 59, 59, 999);
      }
      break;
    }
    case 'customMonth': {
      const [yearM, monthM] = String(customValues?.customMonth || '').split('-').map(Number);
      if (!Number.isFinite(yearM) || !Number.isFinite(monthM) || monthM < 1 || monthM > 12) {
        startDate = null;
        endDate = null;
      } else {
        startDate = new Date(yearM, monthM - 1, 1);
        endDate = new Date(yearM, monthM, 0, 23, 59, 59, 999);
      }
      break;
    }
    case 'customYear': {
      const yearY = parseInt(customValues?.customYear, 10);
      if (!Number.isFinite(yearY)) {
        startDate = null;
        endDate = null;
      } else {
        startDate = new Date(yearY, 0, 1);
        endDate = new Date(yearY, 11, 31, 23, 59, 59, 999);
      }
      break;
    }
    case 'all':
    default:
      startDate = null;
      endDate = null;
      break;
  }
  return { startDate, endDate };
};
