const express = require('express');
const Joi = require('joi');
const Demand = require('../models/demand');
const StaffingService = require('../services/staffingService');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const demandSchema = Joi.object({
  work_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  shift_id: Joi.number().integer().required(),
  min_count: Joi.number().integer().min(0).required(),
  ideal_count: Joi.number().integer().min(0),
  max_count: Joi.number().integer().min(0)
});

const batchDemandSchema = Joi.object({
  demands: Joi.array().items(demandSchema).min(1).required()
});

/**
 * GET /api/demands
 * 取得人力需求列表
 */
router.get('/', (req, res, next) => {
  try {
    const { start_date, end_date, shift_id } = req.query;

    const options = {};
    if (start_date) options.startDate = start_date;
    if (end_date) options.endDate = end_date;
    if (shift_id) options.shiftId = parseInt(shift_id);

    const demands = Demand.findAll(options);
    res.json({
      success: true,
      data: demands,
      count: demands.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/demands/gaps
 * 取得人力缺口
 */
router.get('/gaps', (req, res, next) => {
  try {
    const { start_date, end_date } = req.query;

    if (!start_date || !end_date) {
      throw new BusinessError('請提供 start_date 和 end_date 參數', 'MISSING_PARAMS', 400);
    }

    const gaps = StaffingService.getGaps(start_date, end_date);
    res.json({
      success: true,
      data: gaps,
      total_gap: gaps.reduce((sum, g) => sum + g.gap, 0)
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/demands/status/:date
 * 取得指定日期的人力統計
 */
router.get('/status/:date', (req, res, next) => {
  try {
    const status = Demand.getStaffingStatus(req.params.date);
    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/demands/date/:date
 * 取得指定日期的需求
 */
router.get('/date/:date', (req, res, next) => {
  try {
    const demands = Demand.findByDate(req.params.date);
    res.json({
      success: true,
      data: demands
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/demands
 * 設定人力需求
 */
router.post('/', (req, res, next) => {
  try {
    const { error, value } = demandSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 驗證人數邏輯
    const idealCount = value.ideal_count || value.min_count;
    const maxCount = value.max_count || idealCount * 2;

    if (idealCount < value.min_count) {
      throw new BusinessError('理想人數不能小於最低人數', 'INVALID_COUNT', 400);
    }
    if (maxCount < idealCount) {
      throw new BusinessError('最高人數不能小於理想人數', 'INVALID_COUNT', 400);
    }

    const demand = Demand.upsert({
      ...value,
      ideal_count: idealCount,
      max_count: maxCount
    });

    res.status(201).json({
      success: true,
      data: demand,
      message: '人力需求設定成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/demands/batch
 * 批次設定人力需求
 */
router.post('/batch', (req, res, next) => {
  try {
    const { error, value } = batchDemandSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    Demand.upsertBatch(value.demands);

    res.status(201).json({
      success: true,
      message: `成功設定 ${value.demands.length} 筆人力需求`
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/demands/:date/:shiftId
 * 刪除人力需求
 */
router.delete('/:date/:shiftId', (req, res, next) => {
  try {
    const result = Demand.delete(req.params.date, parseInt(req.params.shiftId));

    if (result.changes === 0) {
      throw new BusinessError('人力需求不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      message: '人力需求已刪除'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
