const { getDatabase } = require('../config/database');

const Shift = {
  /**
   * 取得所有班別
   */
  findAll(options = {}) {
    const db = getDatabase();
    let sql = 'SELECT * FROM shifts WHERE 1=1';
    const params = [];

    if (options.isActive !== undefined) {
      sql += ' AND is_active = ?';
      params.push(options.isActive ? 1 : 0);
    }

    if (options.type) {
      sql += ' AND type = ?';
      params.push(options.type);
    }

    sql += ' ORDER BY start_time';

    const rows = db.prepare(sql).all(...params);
    return rows.map(this._parseRow);
  },

  /**
   * 根據 ID 取得班別
   */
  findById(id) {
    const db = getDatabase();
    const row = db.prepare('SELECT * FROM shifts WHERE id = ?').get(id);
    return row ? this._parseRow(row) : null;
  },

  /**
   * 新增班別
   */
  create(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO shifts (name, type, start_time, end_time, split_start_2, split_end_2, break_minutes, work_hours, required_skills, color, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.name,
      data.type || 'regular',
      data.start_time,
      data.end_time,
      data.split_start_2 || null,
      data.split_end_2 || null,
      data.break_minutes || 0,
      data.work_hours,
      JSON.stringify(data.required_skills || []),
      data.color || '#3B82F6',
      data.is_active !== false ? 1 : 0
    );

    return this.findById(result.lastInsertRowid);
  },

  /**
   * 更新班別
   */
  update(id, data) {
    const db = getDatabase();
    const fields = [];
    const values = [];

    if (data.name !== undefined) {
      fields.push('name = ?');
      values.push(data.name);
    }
    if (data.type !== undefined) {
      fields.push('type = ?');
      values.push(data.type);
    }
    if (data.start_time !== undefined) {
      fields.push('start_time = ?');
      values.push(data.start_time);
    }
    if (data.end_time !== undefined) {
      fields.push('end_time = ?');
      values.push(data.end_time);
    }
    if (data.split_start_2 !== undefined) {
      fields.push('split_start_2 = ?');
      values.push(data.split_start_2);
    }
    if (data.split_end_2 !== undefined) {
      fields.push('split_end_2 = ?');
      values.push(data.split_end_2);
    }
    if (data.break_minutes !== undefined) {
      fields.push('break_minutes = ?');
      values.push(data.break_minutes);
    }
    if (data.work_hours !== undefined) {
      fields.push('work_hours = ?');
      values.push(data.work_hours);
    }
    if (data.required_skills !== undefined) {
      fields.push('required_skills = ?');
      values.push(JSON.stringify(data.required_skills));
    }
    if (data.color !== undefined) {
      fields.push('color = ?');
      values.push(data.color);
    }
    if (data.is_active !== undefined) {
      fields.push('is_active = ?');
      values.push(data.is_active ? 1 : 0);
    }

    if (fields.length === 0) return this.findById(id);

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    db.prepare(`UPDATE shifts SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.findById(id);
  },

  /**
   * 刪除班別（軟刪除）
   */
  delete(id) {
    const db = getDatabase();
    return db.prepare('UPDATE shifts SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
  },

  /**
   * 取得班別的實際結束時間（考慮分段班）
   */
  getActualEndTime(shift) {
    if (shift.type === 'split' && shift.split_end_2) {
      return shift.split_end_2;
    }
    return shift.end_time;
  },

  /**
   * 驗證分段班設定
   */
  validateSplitShift(data, legalConfig) {
    const errors = [];

    if (data.type !== 'split') return { valid: true, errors };

    // 檢查必要欄位
    if (!data.split_start_2 || !data.split_end_2) {
      errors.push('分段班必須設定第二段時間');
      return { valid: false, errors };
    }

    // 計算總工時
    const { calculateHours } = require('../utils/dateUtils');
    const hours1 = calculateHours(data.start_time, data.end_time);
    const hours2 = calculateHours(data.split_start_2, data.split_end_2);
    const totalHours = hours1 + hours2;

    // 檢查總工時上限
    const maxHours = parseFloat(legalConfig.SPLIT_MAX_TOTAL_HOURS || 8);
    if (totalHours > maxHours) {
      errors.push(`分段班總工時 ${totalHours} 小時超過上限 ${maxHours} 小時`);
    }

    // 計算中間休息時間
    const breakHours = calculateHours(data.end_time, data.split_start_2);
    const minBreakMinutes = parseInt(legalConfig.SPLIT_MIN_BREAK || 120);
    if (breakHours * 60 < minBreakMinutes) {
      errors.push(`分段班中間休息 ${breakHours * 60} 分鐘不足最低 ${minBreakMinutes} 分鐘`);
    }

    return { valid: errors.length === 0, errors };
  },

  /**
   * 解析資料行
   */
  _parseRow(row) {
    return {
      ...row,
      required_skills: JSON.parse(row.required_skills || '[]'),
      is_active: row.is_active === 1
    };
  }
};

module.exports = Shift;
