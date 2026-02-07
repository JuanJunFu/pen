const { getDatabase } = require('../config/database');

const Employee = {
  /**
   * 取得所有員工
   */
  findAll(options = {}) {
    const db = getDatabase();
    let sql = 'SELECT * FROM employees WHERE 1=1';
    const params = [];

    if (options.isActive !== undefined) {
      sql += ' AND is_active = ?';
      params.push(options.isActive ? 1 : 0);
    }

    if (options.search) {
      sql += ' AND (name LIKE ? OR employee_no LIKE ?)';
      params.push(`%${options.search}%`, `%${options.search}%`);
    }

    sql += ' ORDER BY employee_no';

    const rows = db.prepare(sql).all(...params);
    return rows.map(this._parseRow);
  },

  /**
   * 根據 ID 取得員工
   */
  findById(id) {
    const db = getDatabase();
    const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
    return row ? this._parseRow(row) : null;
  },

  /**
   * 根據員工編號取得員工
   */
  findByEmployeeNo(employeeNo) {
    const db = getDatabase();
    const row = db.prepare('SELECT * FROM employees WHERE employee_no = ?').get(employeeNo);
    return row ? this._parseRow(row) : null;
  },

  /**
   * 新增員工
   */
  create(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO employees (employee_no, name, hire_date, resign_date, skills, shift_qualifications, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.employee_no,
      data.name,
      data.hire_date,
      data.resign_date || null,
      JSON.stringify(data.skills || []),
      JSON.stringify(data.shift_qualifications || []),
      data.is_active !== false ? 1 : 0
    );

    return this.findById(result.lastInsertRowid);
  },

  /**
   * 更新員工
   */
  update(id, data) {
    const db = getDatabase();
    const fields = [];
    const values = [];

    if (data.name !== undefined) {
      fields.push('name = ?');
      values.push(data.name);
    }
    if (data.employee_no !== undefined) {
      fields.push('employee_no = ?');
      values.push(data.employee_no);
    }
    if (data.hire_date !== undefined) {
      fields.push('hire_date = ?');
      values.push(data.hire_date);
    }
    if (data.resign_date !== undefined) {
      fields.push('resign_date = ?');
      values.push(data.resign_date);
    }
    if (data.skills !== undefined) {
      fields.push('skills = ?');
      values.push(JSON.stringify(data.skills));
    }
    if (data.shift_qualifications !== undefined) {
      fields.push('shift_qualifications = ?');
      values.push(JSON.stringify(data.shift_qualifications));
    }
    if (data.is_active !== undefined) {
      fields.push('is_active = ?');
      values.push(data.is_active ? 1 : 0);
    }

    if (fields.length === 0) return this.findById(id);

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    db.prepare(`UPDATE employees SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.findById(id);
  },

  /**
   * 刪除員工（軟刪除）
   */
  delete(id) {
    const db = getDatabase();
    return db.prepare('UPDATE employees SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
  },

  /**
   * 硬刪除員工
   */
  hardDelete(id) {
    const db = getDatabase();
    return db.prepare('DELETE FROM employees WHERE id = ?').run(id);
  },

  /**
   * 取得指定日期可用的員工（在職且未請假）
   */
  findAvailable(date) {
    const db = getDatabase();
    const sql = `
      SELECT e.* FROM employees e
      WHERE e.is_active = 1
        AND e.hire_date <= ?
        AND (e.resign_date IS NULL OR e.resign_date > ?)
        AND e.id NOT IN (
          SELECT employee_id FROM leaves
          WHERE status = 'approved'
            AND start_date <= ? AND end_date >= ?
        )
      ORDER BY e.employee_no
    `;
    const rows = db.prepare(sql).all(date, date, date, date);
    return rows.map(this._parseRow);
  },

  /**
   * 檢查員工是否具備班別資格
   */
  hasShiftQualification(employeeId, shiftId) {
    const employee = this.findById(employeeId);
    if (!employee) return false;

    // 空陣列表示所有班別都可以
    if (employee.shift_qualifications.length === 0) return true;

    return employee.shift_qualifications.includes(shiftId);
  },

  /**
   * 解析資料行
   */
  _parseRow(row) {
    return {
      ...row,
      skills: JSON.parse(row.skills || '[]'),
      shift_qualifications: JSON.parse(row.shift_qualifications || '[]'),
      is_active: row.is_active === 1
    };
  }
};

module.exports = Employee;
