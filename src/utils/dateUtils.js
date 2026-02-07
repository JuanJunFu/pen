const { format, parse, differenceInHours, differenceInDays, addDays, startOfWeek, endOfWeek, eachDayOfInterval } = require('date-fns');

/**
 * 計算兩個時間字串之間的小時差
 * @param {string} startTime - 開始時間 (HH:mm)
 * @param {string} endTime - 結束時間 (HH:mm)
 * @param {boolean} crossDay - 是否跨日
 * @returns {number} 小時數
 */
function calculateHours(startTime, endTime, crossDay = false) {
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);

  let startMinutes = startH * 60 + startM;
  let endMinutes = endH * 60 + endM;

  if (crossDay || endMinutes < startMinutes) {
    endMinutes += 24 * 60;
  }

  return (endMinutes - startMinutes) / 60;
}

/**
 * 計算班別結束到隔日班別開始的間隔時數
 * @param {string} endTime - 今日班別結束時間
 * @param {string} nextStartTime - 隔日班別開始時間
 * @param {boolean} todayCrossDay - 今日班別是否跨日
 * @returns {number} 間隔小時數
 */
function calculateRestHours(endTime, nextStartTime, todayCrossDay = false) {
  const [endH, endM] = endTime.split(':').map(Number);
  const [nextH, nextM] = nextStartTime.split(':').map(Number);

  let endMinutes = endH * 60 + endM;
  let nextMinutes = nextH * 60 + nextM + 24 * 60; // 隔日加24小時

  if (todayCrossDay) {
    endMinutes += 24 * 60;
  }

  return (nextMinutes - endMinutes) / 60;
}

/**
 * 取得日期區間內的所有日期
 * @param {string} startDate - 開始日期
 * @param {string} endDate - 結束日期
 * @returns {string[]} 日期陣列 (YYYY-MM-DD)
 */
function getDateRange(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  return eachDayOfInterval({ start, end }).map(d => format(d, 'yyyy-MM-dd'));
}

/**
 * 取得指定日期所在週的起迄日期
 * @param {string} dateStr - 日期字串
 * @returns {{ startOfWeek: string, endOfWeek: string }}
 */
function getWeekRange(dateStr) {
  const date = new Date(dateStr);
  return {
    startOfWeek: format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
    endOfWeek: format(endOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd')
  };
}

/**
 * 計算連續工作天數
 * @param {string[]} workDates - 工作日期陣列 (已排序)
 * @param {string} checkDate - 要檢查的日期
 * @returns {number} 到檢查日為止的連續天數
 */
function countConsecutiveDays(workDates, checkDate) {
  const sortedDates = [...workDates].sort();
  const checkIndex = sortedDates.indexOf(checkDate);

  if (checkIndex === -1) return 0;

  let count = 1;
  for (let i = checkIndex - 1; i >= 0; i--) {
    const diff = differenceInDays(new Date(sortedDates[i + 1]), new Date(sortedDates[i]));
    if (diff === 1) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

/**
 * 格式化日期
 * @param {Date|string} date - 日期
 * @param {string} formatStr - 格式字串
 * @returns {string}
 */
function formatDate(date, formatStr = 'yyyy-MM-dd') {
  return format(new Date(date), formatStr);
}

module.exports = {
  calculateHours,
  calculateRestHours,
  getDateRange,
  getWeekRange,
  countConsecutiveDays,
  formatDate,
  addDays: (date, days) => format(addDays(new Date(date), days), 'yyyy-MM-dd')
};
