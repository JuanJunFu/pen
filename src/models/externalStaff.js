const { getDatabase } = require('../config/database');

const STAFF_TYPES = {
  overtime: { name: '內部加班', priority: 1, icon: '⏰' },
  borrow: { name: '集團借調', priority: 2, icon: '🔄' },
  dispatch: { name: '派遣人力', priority: 3, icon: '📋' },
  parttime: { name: '兼職人力', priority: 4, icon: '👤' },
  standby: { name: '儲備人力', priority: 5, icon: '📞' }
};

const ExternalStaff = {
  STAFF_TYPES,

  findAll(options = {}) {
    const db = getDatabase();
    let sql = `
      SELECT es.*, s.name as shift_name, s.color as shift_color
      FROM external_staff es
      LEFT JOIN shifts s ON es.shift_id = s.id
      WHERE 1=1
    `;
    const params = [];

    if (options.type) {
      sql += ' AND es.type = ?';
      params.push(options.type);
    }
    if (options.startDate) {
      sql += ' AND es.work_date >= ?';
      params.push(options.startDate);
    }
    if (options.endDate) {
      sql += ' AND es.work_date <= ?';
      params.push(options.endDate);
    }
    if (options.status) {
      sql += ' AND es.status = ?';
      params.push(options.status);
    }

    sql += ' ORDER BY es.work_date, s.start_time';

    return db.prepare(sql).all(...params);
  },

  findById(id) {
    const db = getDatabase();
    const sql = `
      SELECT es.*, s.name as shift_name, s.color as shift_color
      FROM external_staff es
      LEFT JOIN shifts s ON es.shift_id = s.id
      WHERE es.id = ?
    `;
    return db.prepare(sql).get(id);
  },

  countByDate(date) {
    const db = getDatabase();
    const sql = `
      SELECT COUNT(*) as count FROM external_staff
      WHERE work_date = ? AND status IN ('approved', 'confirmed')
    `;
    return db.prepare(sql).get(date).count;
  },

  create(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO external_staff (type, name, source, work_date, shift_id, status, cost_per_hour, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.type,
      data.name,
      data.source || null,
      data.work_date,
      data.shift_id,
      data.status || 'pending',
      data.cost_per_hour || null,
      data.notes || null
    );

    return this.findById(result.lastInsertRowid);
  },

  approve(id) {
    const db = getDatabase();
    db.prepare(`
      UPDATE external_staff
      SET status = 'approved', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);
    return this.findById(id);
  },

  confirm(id) {
    const db = getDatabase();
    db.prepare(`
      UPDATE external_staff
      SET status = 'confirmed', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);
    return this.findById(id);
  },

  cancel(id) {
    const db = getDatabase();
    db.prepare(`
      UPDATE external_staff
      SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);
    return this.findById(id);
  },

  calculateRatio(startDate, endDate) {
    const db = getDatabase();

    const internalSql = `
      SELECT COUNT(*) as count FROM schedules
      WHERE work_date >= ? AND work_date <= ? AND status != 'cancelled'
    `;
    const internalCount = db.prepare(internalSql).get(startDate, endDate).count;

    const externalSql = `
      SELECT COUNT(*) as count FROM external_staff
      WHERE work_date >= ? AND work_date <= ? AND status IN ('approved', 'confirmed')
    `;
    const externalCount = db.prepare(externalSql).get(startDate, endDate).count;

    const total = internalCount + externalCount;
    const ratio = total > 0 ? externalCount / total : 0;

    return {
      start_date: startDate,
      end_date: endDate,
      internal_count: internalCount,
      external_count: externalCount,
      total_count: total,
      ratio: Math.round(ratio * 100) / 100
    };
  },

  countByType(startDate, endDate) {
    const db = getDatabase();
    const sql = `
      SELECT type, COUNT(*) as count
      FROM external_staff
      WHERE work_date >= ? AND work_date <= ? AND status IN ('approved', 'confirmed')
      GROUP BY type
    `;
    const rows = db.prepare(sql).all(startDate, endDate);

    return rows.map(row => ({
      type: row.type,
      type_name: STAFF_TYPES[row.type]?.name || row.type,
      icon: STAFF_TYPES[row.type]?.icon || '',
      count: row.count
    }));
  }
};

module.exports = ExternalStaff;
