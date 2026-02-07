const Leave = require('../models/leave');
const Demand = require('../models/demand');
const Employee = require('../models/employee');
const { getDateRange } = require('../utils/dateUtils');

/**
 * 請假處理服務
 */
const LeaveProcessor = {
  /**
   * 處理請假申請
   * @param {Object} data - 請假資料
   * @returns {{ leave: Object, autoApproved: boolean, conflicts: Array, warnings: Array }}
   */
  async processLeaveRequest(data) {
    const warnings = [];
    const conflicts = [];

    // 1. 建立請假記錄（可能自動核准）
    const { leave, autoApproved } = Leave.create(data);

    // 2. 如果是自動核准的假別，觸發替補機制通知
    if (autoApproved) {
      const substitutionNeeded = this.checkSubstitutionNeeded(leave);
      if (substitutionNeeded.needed) {
        warnings.push({
          type: 'SUBSTITUTION_NEEDED',
          message: `${leave.leave_type} 已自動核准，需要安排替補人力`,
          details: substitutionNeeded
        });
      }
    }

    // 3. 檢查人力衝突（僅對非自動核准的假別）
    if (!autoApproved) {
      const dateRange = getDateRange(data.start_date, data.end_date);

      for (const date of dateRange) {
        const demands = Demand.findByDate(date);

        for (const demand of demands) {
          const staffingStatus = Demand.getStaffingStatus(date);

          // 計算如果核准這個請假後的人力狀況
          const availableAfterLeave = Employee.findAvailable(date).length - 1;
          const totalMinRequired = staffingStatus.shifts.reduce((sum, s) => sum + s.min_count, 0);

          if (availableAfterLeave < totalMinRequired) {
            conflicts.push({
              date,
              available_after_leave: availableAfterLeave,
              min_required: totalMinRequired,
              gap: totalMinRequired - availableAfterLeave
            });
          }
        }
      }

      if (conflicts.length > 0) {
        warnings.push({
          type: 'STAFFING_CONFLICT',
          message: `請假期間有 ${conflicts.length} 天人力不足`,
          conflicts
        });
      }
    }

    return {
      leave,
      autoApproved,
      conflicts,
      warnings
    };
  },

  /**
   * 檢查是否需要替補
   */
  checkSubstitutionNeeded(leave) {
    const dateRange = getDateRange(leave.start_date, leave.end_date);
    const daysNeedingSubstitution = [];

    for (const date of dateRange) {
      const staffingStatus = Demand.getStaffingStatus(date);

      if (staffingStatus.total_gap > 0) {
        daysNeedingSubstitution.push({
          date,
          gap: staffingStatus.total_gap
        });
      }
    }

    return {
      needed: daysNeedingSubstitution.length > 0,
      days: daysNeedingSubstitution
    };
  },

  /**
   * 建議替代日期
   * @param {string} startDate - 原始開始日期
   * @param {string} endDate - 原始結束日期
   * @param {number} daysNeeded - 需要的天數
   * @returns {Array} 建議的替代日期區間
   */
  suggestAlternateDates(startDate, endDate, daysNeeded = 1) {
    const suggestions = [];
    const { addDays } = require('../utils/dateUtils');

    // 往後找 14 天內的可用日期
    for (let i = 1; i <= 14; i++) {
      const checkStart = addDays(endDate, i);
      const checkEnd = addDays(checkStart, daysNeeded - 1);

      let allDaysAvailable = true;
      const dateRange = getDateRange(checkStart, checkEnd);

      for (const date of dateRange) {
        const staffingStatus = Demand.getStaffingStatus(date);
        if (staffingStatus.total_gap > 0) {
          allDaysAvailable = false;
          break;
        }
      }

      if (allDaysAvailable) {
        suggestions.push({
          start_date: checkStart,
          end_date: checkEnd,
          days_from_original: i
        });

        if (suggestions.length >= 3) break;
      }
    }

    return suggestions;
  },

  /**
   * 取得待審核的請假列表（含衝突檢查結果）
   */
  getPendingWithConflicts() {
    const pendingLeaves = Leave.findPending();

    return pendingLeaves.map(leave => {
      const conflicts = [];
      const dateRange = getDateRange(leave.start_date, leave.end_date);

      for (const date of dateRange) {
        const conflict = Leave.checkConflict(date, 3); // 假設最低需要 3 人
        if (conflict.hasConflict) {
          conflicts.push(conflict);
        }
      }

      return {
        ...leave,
        has_conflicts: conflicts.length > 0,
        conflicts
      };
    });
  },

  /**
   * 取得請假類型的顯示資訊
   */
  getLeaveTypeInfo(leaveType) {
    const typeMap = {
      bereavement: { name: '喪假', priority: 'P0', color: '#EF4444', autoApprove: true },
      wedding: { name: '婚假', priority: 'P1', color: '#EC4899', autoApprove: true },
      maternity: { name: '產假', priority: 'P1', color: '#EC4899', autoApprove: true },
      paternity: { name: '陪產假', priority: 'P1', color: '#EC4899', autoApprove: true },
      annual: { name: '特休假', priority: 'P2', color: '#3B82F6', autoApprove: false },
      sick: { name: '病假', priority: 'P2', color: '#F59E0B', autoApprove: false },
      personal: { name: '事假', priority: 'P3', color: '#6B7280', autoApprove: false },
      swap: { name: '調休', priority: 'P4', color: '#9CA3AF', autoApprove: false }
    };

    return typeMap[leaveType] || { name: leaveType, priority: 'P4', color: '#9CA3AF', autoApprove: false };
  }
};

module.exports = LeaveProcessor;
