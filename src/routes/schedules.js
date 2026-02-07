const express = require('express');
const Joi = require('joi');
const Schedule = require('../models/schedule');
const ConstraintChecker = require('../services/constraintChecker');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const scheduleSchema = Joi.object({
  employee_id: Joi.number().integer().required(),
  shift_id: Joi.number().integer().required(),
  work_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  status: Joi.string().valid('scheduled', 'confirmed', 'completed', 'cancelled').default('scheduled'),
  is_overtime: Joi.boolean().default(false),
  notes: Joi.string().max(500).allow(null, '')
});

const updateSchema = Joi.object({
  shift_id: Joi.number().integer(),
  status: Joi.string().valid('scheduled', 'confirmed', 'completed', 'cancelled'),
  is_overtime: Joi.boolean(),
  notes: Joi.string().max(500).allow(null, '')
});

const batchSchema = Joi.object({
  schedules: Joi.array().items(scheduleSchema).min(1).required(),
  skip_validation: Joi.boolean().default(false)
});

/**
 * GET /api/schedules
 * 取得排班列表
 */
router.get('/', (req, res, next) => {
  try {
    const { start_date, end_date, employee_id, shift_id, status } = req.query;

    const options = {};
    if (start_date) options.startDate = start_date;
    if (end_date) options.endDate = end_date;
    if (employee_id) options.employeeId = parseInt(employee_id);
    if (shift_id) options.shiftId = parseInt(shift_id);
    if (status) options.status = status;

    const schedules = Schedule.findAll(options);
    res.json({
      success: true,
      data: schedules,
      count: schedules.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/schedules/calendar
 * 取得日曆格式排班
 */
router.get('/calendar', (req, res, next) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      throw new BusinessError('請提供 start_date 和 end_date 參數', 'MISSING_PARAMS', 400);
    }

    const calendar = Schedule.getCalendar(start_date, end_date);
    res.json({
      success: true,
      data: calendar
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/schedules/date/:date
 * 取得指定日期的排班
 */
router.get('/date/:date', (req, res, next) => {
  try {
    const schedules = Schedule.findByDate(req.params.date);
    res.json({
      success: true,
      data: schedules,
      count: schedules.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/schedules/:id
 * 取得單一排班
 */
router.get('/:id', (req, res, next) => {
  try {
    const schedule = Schedule.findById(parseInt(req.params.id));
    if (!schedule) {
      throw new BusinessError('排班不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: schedule
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/schedules
 * 新增排班（含約束檢查）
 */
router.post('/', (req, res, next) => {
  try {
    const { error, value } = scheduleSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 執行約束檢查
    const checkResult = ConstraintChecker.check(
      value.employee_id,
      value.shift_id,
      value.work_date
    );

    if (!checkResult.valid) {
      throw new BusinessError(
        '排班不符合規定',
        'CONSTRAINT_VIOLATION',
        400,
        checkResult.errors
      );
    }

    const schedule = Schedule.create(value);

    res.status(201).json({
      success: true,
      data: schedule,
      warnings: checkResult.warnings,
      message: '排班新增成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/schedules/batch
 * 批次新增排班
 */
router.post('/batch', (req, res, next) => {
  try {
    const { error, value } = batchSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    const results = [];
    const errors = [];

    for (const schedule of value.schedules) {
      // 執行約束檢查
      if (!value.skip_validation) {
        const checkResult = ConstraintChecker.check(
          schedule.employee_id,
          schedule.shift_id,
          schedule.work_date
        );

        if (!checkResult.valid) {
          errors.push({
            schedule,
            errors: checkResult.errors
          });
          continue;
        }
      }

      try {
        const created = Schedule.create(schedule);
        results.push(created);
      } catch (err) {
        errors.push({
          schedule,
          errors: [{ code: 'CREATE_FAILED', message: err.message }]
        });
      }
    }

    res.status(errors.length === 0 ? 201 : 207).json({
      success: errors.length === 0,
      data: {
        created: results,
        failed: errors
      },
      message: `成功新增 ${results.length} 筆排班，失敗 ${errors.length} 筆`
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/schedules/validate
 * 驗證排班（不實際新增）
 */
router.post('/validate', (req, res, next) => {
  try {
    const { error, value } = scheduleSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    const checkResult = ConstraintChecker.check(
      value.employee_id,
      value.shift_id,
      value.work_date
    );

    res.json({
      success: true,
      data: checkResult
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/schedules/:id
 * 更新排班
 */
router.put('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Schedule.findById(id);
    if (!existing) {
      throw new BusinessError('排班不存在', 'NOT_FOUND', 404);
    }

    const { error, value } = updateSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 如果更換班別，需要重新檢查約束
    if (value.shift_id && value.shift_id !== existing.shift_id) {
      const checkResult = ConstraintChecker.check(
        existing.employee_id,
        value.shift_id,
        existing.work_date
      );

      if (!checkResult.valid) {
        throw new BusinessError(
          '排班不符合規定',
          'CONSTRAINT_VIOLATION',
          400,
          checkResult.errors
        );
      }
    }

    const schedule = Schedule.update(id, value);
    res.json({
      success: true,
      data: schedule,
      message: '排班更新成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/schedules/:id
 * 刪除排班
 */
router.delete('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Schedule.findById(id);
    if (!existing) {
      throw new BusinessError('排班不存在', 'NOT_FOUND', 404);
    }

    Schedule.delete(id);
    res.json({
      success: true,
      message: '排班已刪除'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
