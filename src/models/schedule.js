const { getDatabase } = require('../config/database');

const Schedule = {
  /**
   * 取得排班列表
   */
  findAll(options = {}) {
    const db = getDatabase();
    let sql = `
      SELECT s.*, e.name as employee_name, e.employee_no, sh.name as shift_name, sh.color as shift_color
      FROM schedules s
      LEFT JOIN employees e ON s.employee_id = e.id
      LEFT JOIN shifts sh ON s.shift_id = sh.id
      WHERE 1=1
    `;
    const params = [];

    if (options.startDate) {
      sql += ' AND s.work_date >= ?';
      params.push(options.startDate);
    }
    if (options.endDate) {
      sql += ' AND s.work_date <= ?';
      params.push(options.endDate);
    }
    if (options.employeeId) {
      sql += ' AND s.employee_id = ?';
      params.push(options.employeeId);
    }
    if (options.shiftId) {
      sql += ' AND s.shift_id = ?';
      params.push(options.shiftId);
    }
    if (options.status) {
      sql += ' AND s.status = ?';
      params.push(options.status);
    }

    sql += ' ORDER BY s.work_date, sh.start_time, e.employee_no';

    return db.prepare(sql).all(...params);
  },

  /**
   * 根據 ID 取得排班
   */
  findById(id) {
    const db = getDatabase();
    const sql = `
      SELECT s.*, e.name as employee_name, e.employee_no, sh.name as shift_name, sh.color as shift_color
      FROM schedules s
      LEFT JOIN employees e ON s.employee_id = e.id
      LEFT JOIN shifts sh ON s.shift_id = sh.id
      WHERE s.id = ?
    `;
    return db.prepare(sql).get(id);
  },

  /**
   * 取得員工在指定日期的排班
   */
  findByEmployeeAndDate(employeeId, workDate) {
    const db = getDatabase();
    return db.prepare('SELECT * FROM schedules WHERE employee_id = ? AND work_date = ?').get(employeeId, workDate);
  },

  /**
   * 取得指定日期的所有排班
   */
  findByDate(workDate) {
    const db = getDatabase();
    const sql = `
      SELECT s.*, e.name as employee_name, e.employee_no, sh.name as shift_name, sh.color as shift_color, sh.start_time, sh.end_time
      FROM schedules s
      LEFT JOIN employees e ON s.employee_id = e.id
      LEFT JOIN shifts sh ON s.shift_id = sh.id
      WHERE s.work_date = ?
      ORDER BY sh.start_time, e.employee_no
    `;
    return db.prepare(sql).all(workDate);
  },

  /**
   * 新增排班
   */
  create(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO schedules (employee_id, shift_id, work_date, status, is_overtime, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.employee_id,
      data.shift_id,
      data.work_date,
      data.status || 'scheduled',
      data.is_overtime ? 1 : 0,
      data.notes || null
    );

    return this.findById(result.lastInsertRowid);
  },

  /**
   * 批次新增排班
   */
  createBatch(schedules) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO schedules (employee_id, shift_id, work_date, status, is_overtime, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insertMany = db.transaction((items) => {
      const results = [];
      for (const item of items) {
        const result = stmt.run(
          item.employee_id,
          item.shift_id,
          item.work_date,
          item.status || 'scheduled',
          item.is_overtime ? 1 : 0,
          item.notes || null
        );
        results.push(result.lastInsertRowid);
      }
      return results;
    });

    return insertMany(schedules);
  },

  /**
   * 更新排班
   */
  update(id, data) {
    const db = getDatabase();
    const fields = [];
    const values = [];

    if (data.shift_id !== undefined) {
      fields.push('shift_id = ?');
      values.push(data.shift_id);
    }
    if (data.status !== undefined) {
      fields.push('status = ?');
      values.push(data.status);
    }
    if (data.is_overtime !== undefined) {
      fields.push('is_overtime = ?');
      values.push(data.is_overtime ? 1 : 0);
    }
    if (data.notes !== undefined) {
      fields.push('notes = ?');
      values.push(data.notes);
    }

    if (fields.length === 0) return this.findById(id);

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    db.prepare(`UPDATE schedules SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.findById(id);
  },

  /**
   * 刪除排班
   */
  delete(id) {
    const db = getDatabase();
    return db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  },

  /**
   * 取得員工在指定週期的工作天數
   */
  countWorkDays(employeeId, startDate, endDate) {
    const db = getDatabase();
    const sql = `
      SELECT COUNT(*) as count FROM schedules
      WHERE employee_id = ? AND work_date >= ? AND work_date <= ? AND status != 'cancelled'
    `;
    return db.prepare(sql).get(employeeId, startDate, endDate).count;
  },

  /**
   * 取得員工的工作日期列表
   */
  getWorkDates(employeeId, startDate, endDate) {
    const db = getDatabase();
    const sql = `
      SELECT work_date FROM schedules
      WHERE employee_id = ? AND work_date >= ? AND work_date <= ? AND status != 'cancelled'
      ORDER BY work_date
    `;
    return db.prepare(sql).all(employeeId, startDate, endDate).map(r => r.work_date);
  },

  /**
   * 取得指定日期各班別的人數統計
   */
  countByDateAndShift(workDate) {
    const db = getDatabase();
    const sql = `
      SELECT shift_id, COUNT(*) as count
      FROM schedules
      WHERE work_date = ? AND status != 'cancelled'
      GROUP BY shift_id
    `;
    return db.prepare(sql).all(workDate);
  },

  /**
   * 取得日曆格式的排班資料
   */
  getCalendar(startDate, endDate) {
    const db = getDatabase();
    const sql = `
      SELECT
        s.work_date,
        s.shift_id,
        sh.name as shift_name,
        sh.color as shift_color,
        COUNT(*) as count,
        GROUP_CONCAT(e.name) as employees
      FROM schedules s
      LEFT JOIN employees e ON s.employee_id = e.id
      LEFT JOIN shifts sh ON s.shift_id = sh.id
      WHERE s.work_date >= ? AND s.work_date <= ? AND s.status != 'cancelled'
      GROUP BY s.work_date, s.shift_id
      ORDER BY s.work_date, sh.start_time
    `;
    return db.prepare(sql).all(startDate, endDate);
  }
};

module.exports = Schedule;
