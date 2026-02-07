const express = require('express');
const Joi = require('joi');
const Shift = require('../models/shift');
const Config = require('../models/config');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const shiftSchema = Joi.object({
  name: Joi.string().required().max(50),
  type: Joi.string().valid('regular', 'split').default('regular'),
  start_time: Joi.string().pattern(/^\d{2}:\d{2}$/).required(),
  end_time: Joi.string().pattern(/^\d{2}:\d{2}$/).required(),
  split_start_2: Joi.string().pattern(/^\d{2}:\d{2}$/).allow(null).when('type', {
    is: 'split',
    then: Joi.required()
  }),
  split_end_2: Joi.string().pattern(/^\d{2}:\d{2}$/).allow(null).when('type', {
    is: 'split',
    then: Joi.required()
  }),
  break_minutes: Joi.number().integer().min(0).default(0),
  work_hours: Joi.number().min(0).max(24).required(),
  required_skills: Joi.array().items(Joi.string()).default([]),
  color: Joi.string().pattern(/^#[0-9A-Fa-f]{6}$/).default('#3B82F6'),
  is_active: Joi.boolean().default(true)
});

const updateSchema = shiftSchema.fork(
  ['name', 'start_time', 'end_time', 'work_hours'],
  (schema) => schema.optional()
);

/**
 * GET /api/shifts
 * 取得班別列表
 */
router.get('/', (req, res, next) => {
  try {
    const { is_active, type } = req.query;

    const options = {};
    if (is_active !== undefined) {
      options.isActive = is_active === 'true' || is_active === '1';
    }
    if (type) {
      options.type = type;
    }

    const shifts = Shift.findAll(options);
    res.json({
      success: true,
      data: shifts,
      count: shifts.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/shifts/:id
 * 取得單一班別
 */
router.get('/:id', (req, res, next) => {
  try {
    const shift = Shift.findById(parseInt(req.params.id));
    if (!shift) {
      throw new BusinessError('班別不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: shift
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/shifts
 * 新增班別
 */
router.post('/', (req, res, next) => {
  try {
    const { error, value } = shiftSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 如果是分段班，驗證設定
    if (value.type === 'split') {
      const legalConfig = Config.getLegalConfig();
      const validation = Shift.validateSplitShift(value, legalConfig);

      if (!validation.valid) {
        throw new BusinessError(
          '分段班設定不符規定',
          'INVALID_SPLIT_SHIFT',
          400,
          validation.errors
        );
      }
    }

    const shift = Shift.create(value);
    res.status(201).json({
      success: true,
      data: shift,
      message: '班別新增成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/shifts/:id
 * 更新班別
 */
router.put('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Shift.findById(id);
    if (!existing) {
      throw new BusinessError('班別不存在', 'NOT_FOUND', 404);
    }

    const { error, value } = updateSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 如果更新為分段班或已是分段班，驗證設定
    const newType = value.type || existing.type;
    if (newType === 'split') {
      const mergedData = { ...existing, ...value };
      const legalConfig = Config.getLegalConfig();
      const validation = Shift.validateSplitShift(mergedData, legalConfig);

      if (!validation.valid) {
        throw new BusinessError(
          '分段班設定不符規定',
          'INVALID_SPLIT_SHIFT',
          400,
          validation.errors
        );
      }
    }

    const shift = Shift.update(id, value);
    res.json({
      success: true,
      data: shift,
      message: '班別更新成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/shifts/:id
 * 刪除班別（軟刪除）
 */
router.delete('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Shift.findById(id);
    if (!existing) {
      throw new BusinessError('班別不存在', 'NOT_FOUND', 404);
    }

    Shift.delete(id);
    res.json({
      success: true,
      message: '班別已停用'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
