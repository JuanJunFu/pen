const Config = require('../models/config');
const Schedule = require('../models/schedule');
const Shift = require('../models/shift');
const Employee = require('../models/employee');
const Leave = require('../models/leave');
const { calculateRestHours, countConsecutiveDays, getWeekRange, getDateRange } = require('../utils/dateUtils');

/**
 * 約束檢查器 - 驗證排班是否符合法規與業務規則
 */
const ConstraintChecker = {
  /**
   * 執行完整的排班檢查
   * @param {number} employeeId - 員工 ID
   * @param {number} shiftId - 班別 ID
   * @param {string} workDate - 工作日期
   * @returns {{ valid: boolean, errors: Array, warnings: Array }}
   */
  check(employeeId, shiftId, workDate) {
    const errors = [];
    const warnings = [];
    const legalConfig = Config.getLegalConfig();

    // 1. 檢查員工存在性
    const employee = Employee.findById(employeeId);
    if (!employee) {
      errors.push({ code: 'EMPLOYEE_NOT_FOUND', message: '員工不存在' });
      return { valid: false, errors, warnings };
    }

    if (!employee.is_active) {
      errors.push({ code: 'EMPLOYEE_INACTIVE', message: '員工已離職或停用' });
      return { valid: false, errors, warnings };
    }

    // 2. 檢查班別存在性
    const shift = Shift.findById(shiftId);
    if (!shift) {
      errors.push({ code: 'SHIFT_NOT_FOUND', message: '班別不存在' });
      return { valid: false, errors, warnings };
    }

    if (!shift.is_active) {
      errors.push({ code: 'SHIFT_INACTIVE', message: '班別已停用' });
      return { valid: false, errors, warnings };
    }

    // 3. 檢查時空唯一性（同一員工同一天只能一班）
    const existingSchedule = Schedule.findByEmployeeAndDate(employeeId, workDate);
    if (existingSchedule) {
      errors.push({
        code: 'DUPLICATE_SCHEDULE',
        message: `員工在 ${workDate} 已有排班`,
        details: { existing_shift_id: existingSchedule.shift_id }
      });
    }

    // 4. 檢查員工資格
    if (!Employee.hasShiftQualification(employeeId, shiftId)) {
      errors.push({
        code: 'NO_QUALIFICATION',
        message: '員工不具備此班別資格'
      });
    }

    // 5. 檢查員工是否在職期間
    if (employee.hire_date > workDate) {
      errors.push({
        code: 'BEFORE_HIRE_DATE',
        message: `排班日期 ${workDate} 早於到職日 ${employee.hire_date}`
      });
    }

    if (employee.resign_date && employee.resign_date <= workDate) {
      errors.push({
        code: 'AFTER_RESIGN_DATE',
        message: `排班日期 ${workDate} 晚於離職日 ${employee.resign_date}`
      });
    }

    // 6. 檢查是否請假
    const leaveEmployeeIds = Leave.getLeaveEmployeeIds(workDate);
    if (leaveEmployeeIds.includes(employeeId)) {
      errors.push({
        code: 'ON_LEAVE',
        message: `員工在 ${workDate} 已請假`
      });
    }

    // 7. 檢查輪班間隔
    const restCheck = this.checkRestHours(employeeId, shiftId, workDate, legalConfig);
    if (!restCheck.valid) {
      errors.push(...restCheck.errors);
    }
    if (restCheck.warnings.length > 0) {
      warnings.push(...restCheck.warnings);
    }

    // 8. 檢查連續工作天數
    const consecutiveCheck = this.checkConsecutiveDays(employeeId, workDate, legalConfig);
    if (!consecutiveCheck.valid) {
      errors.push(...consecutiveCheck.errors);
    }
    if (consecutiveCheck.warnings.length > 0) {
      warnings.push(...consecutiveCheck.warnings);
    }

    // 9. 檢查週工時
    const weeklyHoursCheck = this.checkWeeklyHours(employeeId, shiftId, workDate, legalConfig);
    if (!weeklyHoursCheck.valid) {
      errors.push(...weeklyHoursCheck.errors);
    }
    if (weeklyHoursCheck.warnings.length > 0) {
      warnings.push(...weeklyHoursCheck.warnings);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  },

  /**
   * 檢查輪班間隔
   */
  checkRestHours(employeeId, shiftId, workDate, legalConfig) {
    const errors = [];
    const warnings = [];
    const minRestHours = parseInt(legalConfig.MIN_REST_HOURS || 11);

    const shift = Shift.findById(shiftId);
    if (!shift) return { valid: true, errors, warnings };

    // 檢查前一天的班別
    const { addDays } = require('../utils/dateUtils');
    const prevDate = addDays(workDate, -1);
    const prevSchedule = Schedule.findByEmployeeAndDate(employeeId, prevDate);

    if (prevSchedule) {
      const prevShift = Shift.findById(prevSchedule.shift_id);
      if (prevShift) {
        const prevEndTime = Shift.getActualEndTime(prevShift);
        const restHours = calculateRestHours(prevEndTime, shift.start_time, prevEndTime > '23:59');

        if (restHours < minRestHours) {
          errors.push({
            code: 'INSUFFICIENT_REST',
            message: `輪班間隔 ${restHours.toFixed(1)} 小時不足最低 ${minRestHours} 小時`,
            details: { rest_hours: restHours, min_required: minRestHours }
          });
        } else if (restHours < minRestHours + 1) {
          warnings.push({
            code: 'REST_NEAR_MINIMUM',
            message: `輪班間隔 ${restHours.toFixed(1)} 小時接近最低標準`
          });
        }
      }
    }

    return { valid: errors.length === 0, errors, warnings };
  },

  /**
   * 檢查連續工作天數
   */
  checkConsecutiveDays(employeeId, workDate, legalConfig) {
    const errors = [];
    const warnings = [];
    const maxConsecutive = parseInt(legalConfig.MAX_CONSECUTIVE_DAYS || 6);

    // 取得前後各 maxConsecutive 天的工作日期
    const { addDays } = require('../utils/dateUtils');
    const startDate = addDays(workDate, -maxConsecutive);
    const endDate = addDays(workDate, maxConsecutive);

    const workDates = Schedule.getWorkDates(employeeId, startDate, endDate);

    // 假設新排班加入後計算連續天數
    const allDates = [...workDates, workDate].sort();
    const consecutive = countConsecutiveDays(allDates, workDate);

    if (consecutive > maxConsecutive) {
      errors.push({
        code: 'EXCEED_CONSECUTIVE_DAYS',
        message: `連續工作 ${consecutive} 天超過上限 ${maxConsecutive} 天`,
        details: { consecutive_days: consecutive, max_allowed: maxConsecutive }
      });
    } else if (consecutive === maxConsecutive) {
      warnings.push({
        code: 'AT_CONSECUTIVE_LIMIT',
        message: `連續工作已達 ${consecutive} 天上限`
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  },

  /**
   * 檢查週工時
   */
  checkWeeklyHours(employeeId, shiftId, workDate, legalConfig) {
    const errors = [];
    const warnings = [];
    const maxWeeklyHours = parseInt(legalConfig.MAX_WEEKLY_HOURS || 40);

    const shift = Shift.findById(shiftId);
    if (!shift) return { valid: true, errors, warnings };

    // 取得該週的範圍
    const { startOfWeek, endOfWeek } = getWeekRange(workDate);

    // 計算該週已排班的工時
    const weekSchedules = Schedule.findAll({
      employeeId,
      startDate: startOfWeek,
      endDate: endOfWeek
    });

    let currentHours = 0;
    for (const schedule of weekSchedules) {
      const s = Shift.findById(schedule.shift_id);
      if (s) currentHours += s.work_hours;
    }

    // 加上新班別的工時
    const totalHours = currentHours + shift.work_hours;

    if (totalHours > maxWeeklyHours) {
      errors.push({
        code: 'EXCEED_WEEKLY_HOURS',
        message: `週工時 ${totalHours} 小時超過上限 ${maxWeeklyHours} 小時`,
        details: { total_hours: totalHours, max_allowed: maxWeeklyHours }
      });
    } else if (totalHours > maxWeeklyHours * 0.9) {
      warnings.push({
        code: 'NEAR_WEEKLY_LIMIT',
        message: `週工時 ${totalHours} 小時接近上限`
      });
    }

    return { valid: errors.length === 0, errors, warnings };
  },

  /**
   * 批次檢查多個排班
   */
  checkBatch(schedules) {
    const results = [];
    for (const schedule of schedules) {
      const result = this.check(schedule.employee_id, schedule.shift_id, schedule.work_date);
      results.push({
        ...schedule,
        ...result
      });
    }

    return {
      all_valid: results.every(r => r.valid),
      results
    };
  }
};

module.exports = ConstraintChecker;
