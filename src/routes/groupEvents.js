const express = require('express');
const Joi = require('joi');
const GroupEvent = require('../models/groupEvent');
const StaffingService = require('../services/staffingService');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const groupEventSchema = Joi.object({
  name: Joi.string().required().max(100),
  event_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  end_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow(null),
  expected_participants: Joi.number().integer().min(1).required(),
  min_remain_ratio: Joi.number().min(0).max(1).default(0.2),
  status: Joi.string().valid('planned', 'confirmed', 'completed', 'cancelled').default('planned'),
  notes: Joi.string().max(500).allow(null, '')
});

const updateSchema = groupEventSchema.fork(
  ['name', 'event_date', 'expected_participants'],
  (schema) => schema.optional()
);

/**
 * GET /api/group-events
 * 取得團體活動列表
 */
router.get('/', (req, res, next) => {
  try {
    const { status, start_date, end_date } = req.query;

    const options = {};
    if (status) options.status = status;
    if (start_date) options.startDate = start_date;
    if (end_date) options.endDate = end_date;

    const events = GroupEvent.findAll(options);
    res.json({
      success: true,
      data: events,
      count: events.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/group-events/warnings
 * 取得需要預警的團體活動
 */
router.get('/warnings', (req, res, next) => {
  try {
    const events = GroupEvent.findNeedingWarning();

    // 計算每個活動的人力需求
    const eventsWithNeeds = events.map(event => ({
      ...event,
      staffing_needs: GroupEvent.calculateStaffingNeeds(event.id)
    }));

    res.json({
      success: true,
      data: eventsWithNeeds,
      count: eventsWithNeeds.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/group-events/:id
 * 取得單一團體活動
 */
router.get('/:id', (req, res, next) => {
  try {
    const event = GroupEvent.findById(parseInt(req.params.id));
    if (!event) {
      throw new BusinessError('團體活動不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: event
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/group-events/:id/staffing
 * 取得團體活動的人力需求計算
 */
router.get('/:id/staffing', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const event = GroupEvent.findById(id);
    if (!event) {
      throw new BusinessError('團體活動不存在', 'NOT_FOUND', 404);
    }

    const staffingNeeds = GroupEvent.calculateStaffingNeeds(id);

    res.json({
      success: true,
      data: staffingNeeds
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/group-events
 * 新增團體活動
 */
router.post('/', (req, res, next) => {
  try {
    const { error, value } = groupEventSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 驗證日期
    if (value.end_date && value.end_date < value.event_date) {
      throw new BusinessError('結束日期不能早於開始日期', 'INVALID_DATE_RANGE', 400);
    }

    const event = GroupEvent.create(value);

    // 計算人力需求
    const staffingNeeds = GroupEvent.calculateStaffingNeeds(event.id);

    res.status(201).json({
      success: true,
      data: event,
      staffing_needs: staffingNeeds,
      message: '團體活動新增成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/group-events/:id
 * 更新團體活動
 */
router.put('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = GroupEvent.findById(id);
    if (!existing) {
      throw new BusinessError('團體活動不存在', 'NOT_FOUND', 404);
    }

    const { error, value } = updateSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    const event = GroupEvent.update(id, value);

    res.json({
      success: true,
      data: event,
      message: '團體活動更新成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/group-events/:id
 * 刪除團體活動
 */
router.delete('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = GroupEvent.findById(id);
    if (!existing) {
      throw new BusinessError('團體活動不存在', 'NOT_FOUND', 404);
    }

    GroupEvent.delete(id);

    res.json({
      success: true,
      message: '團體活動已刪除'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
