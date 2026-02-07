const express = require('express');
const Joi = require('joi');
const Employee = require('../models/employee');
const { BusinessError } = require('../middleware/errorHandler');

const router = express.Router();

// 驗證 schema
const employeeSchema = Joi.object({
  employee_no: Joi.string().required().max(50),
  name: Joi.string().required().max(100),
  hire_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  resign_date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow(null),
  skills: Joi.array().items(Joi.string()).default([]),
  shift_qualifications: Joi.array().items(Joi.number().integer()).default([]),
  is_active: Joi.boolean().default(true)
});

const updateSchema = employeeSchema.fork(
  ['employee_no', 'name', 'hire_date'],
  (schema) => schema.optional()
);

/**
 * GET /api/employees
 * 取得員工列表
 */
router.get('/', (req, res, next) => {
  try {
    const { is_active, search } = req.query;

    const options = {};
    if (is_active !== undefined) {
      options.isActive = is_active === 'true' || is_active === '1';
    }
    if (search) {
      options.search = search;
    }

    const employees = Employee.findAll(options);
    res.json({
      success: true,
      data: employees,
      count: employees.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/employees/available
 * 取得指定日期可用的員工
 */
router.get('/available', (req, res, next) => {
  try {
    const { date } = req.query;
    if (!date) {
      throw new BusinessError('請提供日期參數', 'MISSING_DATE', 400);
    }

    const employees = Employee.findAvailable(date);
    res.json({
      success: true,
      data: employees,
      count: employees.length
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/employees/:id
 * 取得單一員工
 */
router.get('/:id', (req, res, next) => {
  try {
    const employee = Employee.findById(parseInt(req.params.id));
    if (!employee) {
      throw new BusinessError('員工不存在', 'NOT_FOUND', 404);
    }

    res.json({
      success: true,
      data: employee
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/employees
 * 新增員工
 */
router.post('/', (req, res, next) => {
  try {
    const { error, value } = employeeSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 檢查員工編號是否重複
    const existing = Employee.findByEmployeeNo(value.employee_no);
    if (existing) {
      throw new BusinessError('員工編號已存在', 'DUPLICATE_EMPLOYEE_NO', 409);
    }

    const employee = Employee.create(value);
    res.status(201).json({
      success: true,
      data: employee,
      message: '員工新增成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/employees/:id
 * 更新員工
 */
router.put('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    // 檢查員工是否存在
    const existing = Employee.findById(id);
    if (!existing) {
      throw new BusinessError('員工不存在', 'NOT_FOUND', 404);
    }

    const { error, value } = updateSchema.validate(req.body);
    if (error) {
      error.isJoi = true;
      throw error;
    }

    // 如果更新員工編號，檢查是否重複
    if (value.employee_no && value.employee_no !== existing.employee_no) {
      const duplicate = Employee.findByEmployeeNo(value.employee_no);
      if (duplicate) {
        throw new BusinessError('員工編號已存在', 'DUPLICATE_EMPLOYEE_NO', 409);
      }
    }

    const employee = Employee.update(id, value);
    res.json({
      success: true,
      data: employee,
      message: '員工更新成功'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/employees/:id
 * 刪除員工（軟刪除）
 */
router.delete('/:id', (req, res, next) => {
  try {
    const id = parseInt(req.params.id);

    const existing = Employee.findById(id);
    if (!existing) {
      throw new BusinessError('員工不存在', 'NOT_FOUND', 404);
    }

    Employee.delete(id);
    res.json({
      success: true,
      message: '員工已停用'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
