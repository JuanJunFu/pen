const express = require('express');
const StaffingService = require('../services/staffingService');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

/**
 * GET /api/staffing/dashboard
 * 取得人力調度儀表板
 */
router.get('/dashboard', (req, res, next) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      throw new BusinessError('請提供 start_date 和 end_date 參數', 'MISSING_PARAMS', 400);
    }

    const dashboard = StaffingService.getDashboard(start_date, end_date);

    res.json({
      success: true,
      data: dashboard
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/staffing/minimum-mode/:date
 * 檢查是否應啟用最小營運模式
 */
router.get('/minimum-mode/:date', (req, res, next) => {
  try {
    const result = StaffingService.checkMinimumOperationMode(req.params.date);

    res.json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/staffing/available-overtime/:date
 * 取得可加班的員工
 */
router.get('/available-overtime/:date', (req, res, next) => {
  try {
    const employees = StaffingService.findAvailableForOvertime(req.params.date);

    res.json({
      success: true,
      data: employees,
      count: employees.length
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
