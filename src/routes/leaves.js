const express = require('express');
const Joi = require('joi');
const Leave = require('../models/leave');
const LeaveProcessor = require('../services/leaveProcessor');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const leaveSchema = Joi.object({
  employee_id: Joi.number().integer().required(),
  leave_type: Joi.string().valid(
    'bereavement', 'wedding', 'maternity', 'paternity',
    'annual', 'sick', 'personal', 'swap'
  ).required(),
  start_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  end_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  reason: Joi.string().max(500).allow(null, '')
});

/**
 * GET /api/leaves
 * 取得請假列表
 */
router.get('/', (req, res, next) => {
  try {
    const { employee_id, status, priority, start_date, end_date } = req.query;

    const options = {};
    if (employee_id) options.employeeId = parseInt(employee_id);
    if (status) options.status = status;
    if (priority) options.priority = priority;
    if (start_date) options.startDate = start_date;
    if (end_date) options.endDate = end_date;

    const leaves = Leave.findAll(options);

    // 加入類型資訊
    const enrichedLeaves = leaves.map(leave => ({
      ...leave,
      type_info: LeaveProcessor.getLeaveTypeInfo(leave.leave_type)
    }));

    res.json({
      success: true,
      data: enrichedLeaves,
      count: enrichedLeaves.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/leaves/pending
 * 取得待審核的請假列表（含衝突檢查）
 */
router.get('/pending', (req, res, next) => {
  try {
    const pendingLeaves = LeaveProcessor.getPendingWithConflicts();
    res.json({
      success: true,
      data: pendingLeaves,
      count: pendingLeaves.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/leaves/types
 * 取得所有假別類型資訊
 */
router.get('/types', (req, res, next) => {
  try {
    const types = [
      'bereavement', 'wedding', 'maternity', 'paternity',
      'annual', 'sick', 'personal', 'swap'
    ].map(type => ({
      type,
      ...LeaveProcessor.getLeaveTypeInfo(type)
    }));

    res.json({
      success: true,
      data: types
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/leaves/conflicts/:date
 * 檢查指定日期的人力衝突
 */
router.get('/conflicts/:date', (req, res, next) => {
  try {
    const minRequired = parseInt(req.query.min_required) || 3;
    const conflict = Leave.checkConflict(req.params.date, minRequired);

    res.json({
      success: true,
      data: conflict
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/leaves/:id
 * 取得單一請假
 */
router.get('/:id', (req, res, next) => {
  try {
    const leave = Leave.findById(parseInt(req.params.id));
    if (!leave) {
      throw new BusinessError('請假記錄不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: {
        ...leave,
        type_info: LeaveProcessor.getLeaveTypeInfo(leave.leave_type)
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/leaves
 * 申請請假
 */
router.post('/', async (req, res, next) => {
  try {
    const { error, value } = leaveSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 驗證日期順序
    if (value.end_date < value.start_date) {
      throw new BusinessError('結束日期不能早於開始日期', 'INVALID_DATE_RANGE', 400);
    }

    const result = await LeaveProcessor.processLeaveRequest(value);

    res.status(201).json({
      success: true,
      data: {
        ...result.leave,
        type_info: LeaveProcessor.getLeaveTypeInfo(result.leave.leave_type)
      },
      auto_approved: result.autoApproved,
      warnings: result.warnings,
      message: result.autoApproved
        ? `${LeaveProcessor.getLeaveTypeInfo(value.leave_type).name}已自動核准`
        : '請假申請已送出，等待審核'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/leaves/:id/approve
 * 核准請假
 */
router.put('/:id/approve', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Leave.findById(id);
    if (!existing) {
      throw new BusinessError('請假記錄不存在', 'NOT_FOUND', 404);
    }

    if (existing.status !== 'pending') {
      throw new BusinessError(`無法核准狀態為 ${existing.status} 的請假`, 'INVALID_STATUS', 400);
    }

    const leave = Leave.approve(id, req.body.approved_by);

    res.json({
      success: true,
      data: leave,
      message: '請假已核准'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/leaves/:id/reject
 * 駁回請假
 */
router.put('/:id/reject', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Leave.findById(id);
    if (!existing) {
      throw new BusinessError('請假記錄不存在', 'NOT_FOUND', 404);
    }

    if (existing.status !== 'pending') {
      throw new BusinessError(`無法駁回狀態為 ${existing.status} 的請假`, 'INVALID_STATUS', 400);
    }

    // P0/P1 假別不可駁回
    if (['P0', 'P1'].includes(existing.priority)) {
      throw new BusinessError(
        `${LeaveProcessor.getLeaveTypeInfo(existing.leave_type).name}不可駁回`,
        'CANNOT_REJECT',
        400
      );
    }

    const leave = Leave.reject(id, req.body.reason);

    res.json({
      success: true,
      data: leave,
      message: '請假已駁回'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/leaves/:id/cancel
 * 取消請假
 */
router.put('/:id/cancel', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Leave.findById(id);
    if (!existing) {
      throw new BusinessError('請假記錄不存在', 'NOT_FOUND', 404);
    }

    if (['cancelled', 'rejected'].includes(existing.status)) {
      throw new BusinessError(`無法取消狀態為 ${existing.status} 的請假`, 'INVALID_STATUS', 400);
    }

    const leave = Leave.cancel(id);

    res.json({
      success: true,
      data: leave,
      message: '請假已取消'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/leaves/:id/alternatives
 * 取得替代日期建議
 */
router.get('/:id/alternatives', (req, res, next) => {
  try {
    const leave = Leave.findById(parseInt(req.params.id));
    if (!leave) {
      throw new BusinessError('請假記錄不存在', 'NOT_FOUND', 404);
    }

    const { differenceInDays } = require('date-fns');
    const daysNeeded = differenceInDays(new Date(leave.end_date), new Date(leave.start_date)) + 1;

    const alternatives = LeaveProcessor.suggestAlternateDates(
      leave.start_date,
      leave.end_date,
      daysNeeded
    );

    res.json({
      success: true,
      data: alternatives
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
