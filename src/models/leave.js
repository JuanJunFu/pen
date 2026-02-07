const { getDatabase } = require('../config/database');

// 假別對應優先等級
const LEAVE_PRIORITY_MAP = {
  bereavement: 'P0',  // 喪假
  wedding: 'P1',      // 婚假
  maternity: 'P1',    // 產假
  paternity: 'P1',    // 陪產假
  annual: 'P2',       // 特休
  sick: 'P2',         // 病假
  personal: 'P3',     // 事假
  swap: 'P4'          // 調休
};

// 自動核准的假別
const AUTO_APPROVE_TYPES = ['bereavement', 'wedding', 'maternity', 'paternity'];

const Leave = {
  LEAVE_PRIORITY_MAP,
  AUTO_APPROVE_TYPES,

  findAll(options = {}) {
    const db = getDatabase();
    let sql = `
      SELECT l.*, e.name as employee_name, e.employee_no
      FROM leaves l
      LEFT JOIN employees e ON l.employee_id = e.id
      WHERE 1=1
    `;
    const params = [];

    if (options.employeeId) {
      sql += ' AND l.employee_id = ?';
      params.push(options.employeeId);
    }
    if (options.status) {
      sql += ' AND l.status = ?';
      params.push(options.status);
    }
    if (options.priority) {
      sql += ' AND l.priority = ?';
      params.push(options.priority);
    }
    if (options.startDate) {
      sql += ' AND l.end_date >= ?';
      params.push(options.startDate);
    }
    if (options.endDate) {
      sql += ' AND l.start_date <= ?';
      params.push(options.endDate);
    }

    sql += ' ORDER BY l.priority, l.start_date';

    return db.prepare(sql).all(...params);
  },

  findById(id) {
    const db = getDatabase();
    const sql = `
      SELECT l.*, e.name as employee_name, e.employee_no
      FROM leaves l
      LEFT JOIN employees e ON l.employee_id = e.id
      WHERE l.id = ?
    `;
    return db.prepare(sql).get(id);
  },

  countByDate(date) {
    const db = getDatabase();
    const sql = `
      SELECT COUNT(*) as count FROM leaves
      WHERE status = 'approved' AND start_date <= ? AND end_date >= ?
    `;
    return db.prepare(sql).get(date, date).count;
  },

  getLeaveEmployeeIds(date) {
    const db = getDatabase();
    const sql = `
      SELECT employee_id FROM leaves
      WHERE status = 'approved' AND start_date <= ? AND end_date >= ?
    `;
    return db.prepare(sql).all(date, date).map(r => r.employee_id);
  },

  create(data) {
    const db = getDatabase();
    const priority = LEAVE_PRIORITY_MAP[data.leave_type] || 'P4';
    const shouldAutoApprove = AUTO_APPROVE_TYPES.includes(data.leave_type);
    const status = shouldAutoApprove ? 'approved' : 'pending';

    const stmt = db.prepare(`
      INSERT INTO leaves (employee_id, leave_type, priority, start_date, end_date, status, reason, approved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.employee_id,
      data.leave_type,
      priority,
      data.start_date,
      data.end_date,
      status,
      data.reason || null,
      shouldAutoApprove ? new Date().toISOString() : null
    );

    return {
      leave: this.findById(result.lastInsertRowid),
      autoApproved: shouldAutoApprove
    };
  },

  approve(id, approvedBy = null) {
    const db = getDatabase();
    const stmt = db.prepare(`
      UPDATE leaves
      SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);
    stmt.run(approvedBy, id);
    return this.findById(id);
  },

  reject(id, reason = null) {
    const db = getDatabase();
    const stmt = db.prepare(`
      UPDATE leaves
      SET status = 'rejected', reason = COALESCE(?, reason), updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);
    stmt.run(reason, id);
    return this.findById(id);
  },

  cancel(id) {
    const db = getDatabase();
    const stmt = db.prepare(`
      UPDATE leaves
      SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);
    stmt.run(id);
    return this.findById(id);
  },

  checkConflict(date, minRequired = 1) {
    const leaveCount = this.countByDate(date);
    const Employee = require('./employee');
    const availableEmployees = Employee.findAvailable(date);

    return {
      date,
      leaveCount,
      availableCount: availableEmployees.length,
      minRequired,
      hasConflict: availableEmployees.length < minRequired,
      gap: minRequired - availableEmployees.length
    };
  },

  findPending() {
    const db = getDatabase();
    const sql = `
      SELECT l.*, e.name as employee_name, e.employee_no
      FROM leaves l
      LEFT JOIN employees e ON l.employee_id = e.id
      WHERE l.status = 'pending'
      ORDER BY
        CASE l.priority
          WHEN 'P0' THEN 0
          WHEN 'P1' THEN 1
          WHEN 'P2' THEN 2
          WHEN 'P3' THEN 3
          WHEN 'P4' THEN 4
        END,
        l.created_at
    `;
    return db.prepare(sql).all();
  }
};

module.exports = Leave;
