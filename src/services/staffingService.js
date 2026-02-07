const Demand = require('../models/demand');
const Schedule = require('../models/schedule');
const Leave = require('../models/leave');
const Employee = require('../models/employee');
const ExternalStaff = require('../models/externalStaff');
const GroupEvent = require('../models/groupEvent');
const Config = require('../models/config');
const { getDateRange } = require('../utils/dateUtils');

/**
 * 人力調度服務
 */
const StaffingService = {
  /**
   * 取得人力調度儀表板資料
   * @param {string} startDate - 開始日期
   * @param {string} endDate - 結束日期
   */
  getDashboard(startDate, endDate) {
    const legalConfig = Config.getLegalConfig();
    const dateRange = getDateRange(startDate, endDate);

    // 每日人力統計
    const dailyStats = dateRange.map(date => {
      const staffing = Demand.getStaffingStatus(date);
      const externalCount = ExternalStaff.countByDate(date);

      return {
        date,
        ...staffing,
        external_count: externalCount
      };
    });

    // 彙總統計
    const summary = {
      total_days: dateRange.length,
      days_with_gap: dailyStats.filter(d => d.total_gap > 0).length,
      total_gap: dailyStats.reduce((sum, d) => sum + d.total_gap, 0),
      total_leave_count: dailyStats.reduce((sum, d) => sum + d.leave_count, 0),
      total_external_count: dailyStats.reduce((sum, d) => sum + d.external_count, 0)
    };

    // 外部人力佔比
    const ratio = ExternalStaff.calculateRatio(startDate, endDate);
    const maxRatio = parseFloat(legalConfig.EXT_STAFF_MAX_RATIO || 0.5);

    // 外部人力分類統計
    const externalByType = ExternalStaff.countByType(startDate, endDate);

    // 需要預警的團體活動
    const upcomingEvents = GroupEvent.findNeedingWarning();

    // 人力缺口警告
    const warnings = [];

    if (summary.days_with_gap > 0) {
      warnings.push({
        type: 'STAFFING_GAP',
        severity: summary.days_with_gap > 3 ? 'critical' : 'warning',
        message: `本週有 ${summary.days_with_gap} 天人力缺口，共缺 ${summary.total_gap} 人次`
      });
    }

    if (ratio.ratio > maxRatio) {
      warnings.push({
        type: 'EXTERNAL_RATIO_EXCEEDED',
        severity: 'warning',
        message: `外部人力佔比 ${(ratio.ratio * 100).toFixed(0)}% 超過上限 ${(maxRatio * 100).toFixed(0)}%`
      });
    }

    for (const event of upcomingEvents) {
      const needs = GroupEvent.calculateStaffingNeeds(event.id);
      if (needs.gap > 0) {
        warnings.push({
          type: 'GROUP_EVENT_GAP',
          severity: 'warning',
          message: `團體活動「${event.name}」(${event.event_date}) 人力缺口 ${needs.gap} 人`
        });
      }
    }

    return {
      period: { start_date: startDate, end_date: endDate },
      summary,
      daily_stats: dailyStats,
      external_ratio: ratio,
      external_by_type: externalByType,
      upcoming_events: upcomingEvents,
      warnings
    };
  },

  /**
   * 取得人力缺口列表
   */
  getGaps(startDate, endDate) {
    return Demand.calculateGaps(startDate, endDate);
  },

  /**
   * 建議補位策略
   * @param {string} date - 日期
   * @param {number} gapCount - 缺口人數
   */
  suggestStaffingStrategy(date, gapCount) {
    const suggestions = [];
    let remaining = gapCount;

    // 1. 優先內部加班
    const availableForOvertime = this.findAvailableForOvertime(date);
    if (availableForOvertime.length > 0 && remaining > 0) {
      const overtimeCount = Math.min(remaining, availableForOvertime.length);
      suggestions.push({
        type: 'overtime',
        type_name: '內部加班',
        count: overtimeCount,
        priority: 1,
        employees: availableForOvertime.slice(0, overtimeCount)
      });
      remaining -= overtimeCount;
    }

    // 2. 集團借調
    if (remaining > 0) {
      const borrowCount = Math.min(remaining, Math.ceil(gapCount * 0.3));
      suggestions.push({
        type: 'borrow',
        type_name: '集團借調',
        count: borrowCount,
        priority: 2
      });
      remaining -= borrowCount;
    }

    // 3. 派遣人力
    if (remaining > 0) {
      suggestions.push({
        type: 'dispatch',
        type_name: '派遣人力',
        count: remaining,
        priority: 3
      });
    }

    return {
      date,
      gap: gapCount,
      suggestions,
      estimated_cost: this.estimateCost(suggestions)
    };
  },

  /**
   * 找出可加班的員工
   */
  findAvailableForOvertime(date) {
    const legalConfig = Config.getLegalConfig();
    const maxWeeklyHours = parseInt(legalConfig.MAX_WEEKLY_HOURS || 40);
    const maxMonthlyOT = parseInt(legalConfig.MAX_MONTHLY_OT || 46);

    // 取得當天沒有排班的在職員工
    const allEmployees = Employee.findAll({ isActive: true });
    const scheduledEmployeeIds = Schedule.findByDate(date).map(s => s.employee_id);
    const onLeaveIds = Leave.getLeaveEmployeeIds(date);

    const available = allEmployees.filter(emp =>
      !scheduledEmployeeIds.includes(emp.id) &&
      !onLeaveIds.includes(emp.id)
    );

    // TODO: 進一步檢查週工時和月加班時數
    return available.map(emp => ({
      id: emp.id,
      name: emp.name,
      employee_no: emp.employee_no
    }));
  },

  /**
   * 估算補位成本
   */
  estimateCost(suggestions) {
    const costMap = {
      overtime: 300,   // 加班費每小時
      borrow: 200,     // 借調每小時
      dispatch: 400,   // 派遣每小時
      parttime: 250,   // 兼職每小時
      standby: 180     // 儲備每小時
    };

    const hoursPerShift = 8;

    let totalCost = 0;
    for (const suggestion of suggestions) {
      const hourlyRate = costMap[suggestion.type] || 200;
      totalCost += suggestion.count * hoursPerShift * hourlyRate;
    }

    return totalCost;
  },

  /**
   * 檢查是否應啟用最小營運模式
   * @param {string} date - 日期
   */
  checkMinimumOperationMode(date) {
    const staffingStatus = Demand.getStaffingStatus(date);
    const availableCount = Employee.findAvailable(date).length;
    const totalRequired = staffingStatus.shifts.reduce((sum, s) => sum + s.min_count, 0);

    const coverageRatio = totalRequired > 0 ? availableCount / totalRequired : 1;

    if (coverageRatio < 0.7) {
      return {
        recommended: true,
        coverage_ratio: coverageRatio,
        available_count: availableCount,
        required_count: totalRequired,
        strategies: [
          { name: '縮減營業時段', description: '減少開店時數' },
          { name: '合併班別', description: '將三班合併為兩班制' },
          { name: '分段班覆蓋', description: '用分段班覆蓋尖峰時段' },
          { name: '一人多工支援', description: '交叉訓練員工跨職能支援' }
        ]
      };
    }

    return {
      recommended: false,
      coverage_ratio: coverageRatio
    };
  }
};

module.exports = StaffingService;
