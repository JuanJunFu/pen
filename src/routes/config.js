const express = require('express');
const Joi = require('joi');
const Config = require('../models/config');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 法規參數更新 schema
const legalConfigSchema = Joi.object().pattern(
  Joi.string(),
  Joi.alternatives().try(Joi.string(), Joi.number())
);

// 權重配置 schema
const weightConfigSchema = Joi.object({
  template_name: Joi.string().max(50).required(),
  weight_shortage: Joi.number().min(0).max(1000),
  weight_overtime: Joi.number().min(0).max(1000),
  weight_fairness: Joi.number().min(0).max(1000),
  weight_preference: Joi.number().min(0).max(1000),
  weight_stability: Joi.number().min(0).max(1000),
  is_active: Joi.boolean()
});

/**
 * GET /api/config/legal
 * 取得法規參數
 */
router.get('/legal', (req, res, next) => {
  try {
    const config = Config.getLegalConfig();
    res.json({
      success: true,
      data: config
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/config/legal/list
 * 取得法規參數列表（含說明）
 */
router.get('/legal/list', (req, res, next) => {
  try {
    const list = Config.getLegalConfigList();

    // 按類別分組
    const grouped = list.reduce((acc, item) => {
      const category = item.category || 'general';
      if (!acc[category]) acc[category] = [];
      acc[category].push(item);
      return acc;
    }, {});

    res.json({
      success: true,
      data: grouped
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/config/legal
 * 更新法規參數
 */
router.put('/legal', (req, res, next) => {
  try {
    const { error, value } = legalConfigSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    Config.updateLegalParams(value);

    const updatedConfig = Config.getLegalConfig();
    res.json({
      success: true,
      data: updatedConfig,
      message: '法規參數更新成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/config/weights
 * 取得所有權重配置
 */
router.get('/weights', (req, res, next) => {
  try {
    const configs = Config.getWeightConfigs();
    res.json({
      success: true,
      data: configs
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/config/weights/active
 * 取得啟用中的權重配置
 */
router.get('/weights/active', (req, res, next) => {
  try {
    const config = Config.getActiveWeightConfig();
    if (!config) {
      throw new BusinessError('沒有啟用中的權重配置', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: config
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/config/weights
 * 新增權重配置
 */
router.post('/weights', (req, res, next) => {
  try {
    const { error, value } = weightConfigSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    const config = Config.createWeightConfig(value);
    res.status(201).json({
      success: true,
      data: config,
      message: '權重配置新增成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/config/weights/:id
 * 更新權重配置
 */
router.put('/weights/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const { error, value } = weightConfigSchema.fork(['template_name'], s => s.optional()).validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    const config = Config.updateWeightConfig(id, value);
    if (!config) {
      throw new BusinessError('權重配置不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: config,
      message: '權重配置更新成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/config/weights/:id/activate
 * 啟用權重配置
 */
router.put('/weights/:id/activate', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);
    const config = Config.setActiveWeightConfig(id);

    res.json({
      success: true,
      data: config,
      message: `已啟用「${config.template_name}」權重配置`
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
