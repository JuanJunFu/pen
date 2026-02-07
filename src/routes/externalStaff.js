const express = require('express');
const Joi = require('joi');
const ExternalStaff = require('../models/externalStaff');
const StaffingService = require('../services/staffingService');
const Config = require('../models/config');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const externalStaffSchema = Joi.object({
  type: Joi.string().valid('overtime', 'borrow', 'dispatch', 'parttime', 'standby').required(),
  name: Joi.string().required().max(100),
  source: Joi.string().max(200).allow(null, ''),
  work_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  shift_id: Joi.number().integer().required(),
  cost_per_hour: Joi.number().min(0).allow(null),
  notes: Joi.string().max(500).allow(null, '')
});

/**
 * GET /api/external-staff
 * 取得外部人力列表
 */
router.get('/', (req, res, next) => {
  try {
    const { type, start_date, end_date, status } = req.query;

    const options = {};
    if (type) options.type = type;
    if (start_date) options.startDate = start_date;
    if (end_date) options.endDate = end_date;
    if (status) options.status = status;

    const staff = ExternalStaff.findAll(options);

    // 加入類型資訊
    const enrichedStaff = staff.map(s => ({
      ...s,
      type_info: ExternalStaff.STAFF_TYPES[s.type]
    }));

    res.json({
      success: true,
      data: enrichedStaff,
      count: enrichedStaff.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/external-staff/types
 * 取得外部人力類型
 */
router.get('/types', (req, res, next) => {
  try {
    const types = Object.entries(ExternalStaff.STAFF_TYPES).map(([key, value]) => ({
      type: key,
      ...value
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
 * GET /api/external-staff/ratio
 * 取得外部人力佔比
 */
router.get('/ratio', (req, res, next) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      throw new BusinessError('請提供 start_date 和 end_date 參數', 'MISSING_PARAMS', 400);
    }

    const ratio = ExternalStaff.calculateRatio(start_date, end_date);
    const legalConfig = Config.getLegalConfig();
    const maxRatio = parseFloat(legalConfig.EXT_STAFF_MAX_RATIO || 0.5);

    res.json({
      success: true,
      data: {
        ...ratio,
        max_ratio: maxRatio,
        is_exceeded: ratio.ratio > maxRatio
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/external-staff/by-type
 * 依類型統計外部人力
 */
router.get('/by-type', (req, res, next) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      throw new BusinessError('請提供 start_date 和 end_date 參數', 'MISSING_PARAMS', 400);
    }

    const stats = ExternalStaff.countByType(start_date, end_date);
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/external-staff/suggestion/:date
 * 取得補位策略建議
 */
router.get('/suggestion/:date', (req, res, next) => {
  try {
    const { gap } = req.query;
    const gapCount = parseInt(gap) || 1;

    const suggestion = StaffingService.suggestStaffingStrategy(req.params.date, gapCount);
    res.json({
      success: true,
      data: suggestion
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/external-staff/:id
 * 取得單一外部人力
 */
router.get('/:id', (req, res, next) => {
  try {
    const staff = ExternalStaff.findById(parseInt(req.params.id));
    if (!staff) {
      throw new BusinessError('外部人力記錄不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: {
        ...staff,
        type_info: ExternalStaff.STAFF_TYPES[staff.type]
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/external-staff
 * 申請外部人力
 */
router.post('/', (req, res, next) => {
  try {
    const { error, value } = externalStaffSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    const staff = ExternalStaff.create(value);

    res.status(201).json({
      success: true,
      data: {
        ...staff,
        type_info: ExternalStaff.STAFF_TYPES[staff.type]
      },
      message: '外部人力申請已送出'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/external-staff/:id/approve
 * 核准外部人力申請
 */
router.put('/:id/approve', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = ExternalStaff.findById(id);
    if (!existing) {
      throw new BusinessError('外部人力記錄不存在', 'NOT_FOUND', 404);
    }

    if (existing.status !== 'pending') {
      throw new BusinessError(`無法核准狀態為 ${existing.status} 的申請`, 'INVALID_STATUS', 400);
    }

    // 檢查外部人力佔比
    const { start_date, end_date } = req.query;
    if (start_date && end_date) {
      const ratio = ExternalStaff.calculateRatio(start_date, end_date);
      const legalConfig = Config.getLegalConfig();
      const maxRatio = parseFloat(legalConfig.EXT_STAFF_MAX_RATIO || 0.5);

      if (ratio.ratio >= maxRatio) {
        throw new BusinessError(
          `外部人力佔比已達上限 ${(maxRatio * 100).toFixed(0)}%`,
          'RATIO_EXCEEDED',
          400
        );
      }
    }

    const staff = ExternalStaff.approve(id);

    res.json({
      success: true,
      data: staff,
      message: '外部人力申請已核准'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/external-staff/:id/confirm
 * 確認外部人力到位
 */
router.put('/:id/confirm', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = ExternalStaff.findById(id);
    if (!existing) {
      throw new BusinessError('外部人力記錄不存在', 'NOT_FOUND', 404);
    }

    if (existing.status !== 'approved') {
      throw new BusinessError(`無法確認狀態為 ${existing.status} 的申請`, 'INVALID_STATUS', 400);
    }

    const staff = ExternalStaff.confirm(id);

    res.json({
      success: true,
      data: staff,
      message: '外部人力已確認到位'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/external-staff/:id/cancel
 * 取消外部人力
 */
router.put('/:id/cancel', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = ExternalStaff.findById(id);
    if (!existing) {
      throw new BusinessError('外部人力記錄不存在', 'NOT_FOUND', 404);
    }

    if (existing.status === 'cancelled') {
      throw new BusinessError('該申請已取消', 'ALREADY_CANCELLED', 400);
    }

    const staff = ExternalStaff.cancel(id);

    res.json({
      success: true,
      data: staff,
      message: '外部人力已取消'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
