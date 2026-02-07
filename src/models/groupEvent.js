const { getDatabase } = require('../config/database');
const { differenceInDays } = require('date-fns');

const GroupEvent = {
  findAll(options = {}) {
    const db = getDatabase();
    let sql = 'SELECT * FROM group_events WHERE 1=1';
    const params = [];

    if (options.status) {
      sql += ' AND status = ?';
      params.push(options.status);
    }
    if (options.startDate) {
      sql += ' AND event_date >= ?';
      params.push(options.startDate);
    }
    if (options.endDate) {
      sql += ' AND event_date <= ?';
      params.push(options.endDate);
    }

    sql += ' ORDER BY event_date';

    const rows = db.prepare(sql).all(...params);

    const today = new Date();
    return rows.map(row => ({
      ...row,
      days_remaining: differenceInDays(new Date(row.event_date), today)
    }));
  },

  findById(id) {
    const db = getDatabase();
    const row = db.prepare('SELECT * FROM group_events WHERE id = ?').get(id);
    if (!row) return null;

    const today = new Date();
    return {
      ...row,
      days_remaining: differenceInDays(new Date(row.event_date), today)
    };
  },

  create(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO group_events (name, event_date, end_date, expected_participants, min_remain_ratio, status, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.name,
      data.event_date,
      data.end_date || data.event_date,
      data.expected_participants,
      data.min_remain_ratio || 0.2,
      data.status || 'planned',
      data.notes || null
    );

    return this.findById(result.lastInsertRowid);
  },

  update(id, data) {
    const db = getDatabase();
    const fields = [];
    const values = [];

    if (data.name !== undefined) {
      fields.push('name = ?');
      values.push(data.name);
    }
    if (data.event_date !== undefined) {
      fields.push('event_date = ?');
      values.push(data.event_date);
    }
    if (data.end_date !== undefined) {
      fields.push('end_date = ?');
      values.push(data.end_date);
    }
    if (data.expected_participants !== undefined) {
      fields.push('expected_participants = ?');
      values.push(data.expected_participants);
    }
    if (data.min_remain_ratio !== undefined) {
      fields.push('min_remain_ratio = ?');
      values.push(data.min_remain_ratio);
    }
    if (data.status !== undefined) {
      fields.push('status = ?');
      values.push(data.status);
    }
    if (data.notes !== undefined) {
      fields.push('notes = ?');
      values.push(data.notes);
    }

    if (fields.length === 0) return this.findById(id);

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    db.prepare(`UPDATE group_events SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.findById(id);
  },

  delete(id) {
    const db = getDatabase();
    return db.prepare('DELETE FROM group_events WHERE id = ?').run(id);
  },

  calculateStaffingNeeds(id) {
    const event = this.findById(id);
    if (!event) return null;

    const Employee = require('./employee');
    const Config = require('./config');
    const ExternalStaff = require('./externalStaff');

    const totalEmployees = Employee.findAll({ isActive: true }).length;
    const minRemainCount = Math.ceil(totalEmployees * event.min_remain_ratio);
    const maxParticipants = totalEmployees - minRemainCount;
    const gap = event.expected_participants > maxParticipants
      ? event.expected_participants - maxParticipants
      : 0;

    const externalStaff = ExternalStaff.findAll({
      startDate: event.event_date,
      endDate: event.end_date || event.event_date,
      status: 'approved'
    });

    const suggestions = [];
    let remainingGap = gap;

    if (remainingGap > 0) {
      const borrowCount = Math.min(remainingGap, Math.ceil(remainingGap * 0.4));
      if (borrowCount > 0) {
        suggestions.push({
          type: 'borrow',
          type_name: '集團借調',
          count: borrowCount,
          priority: 1
        });
        remainingGap -= borrowCount;
      }

      const dispatchCount = Math.min(remainingGap, Math.ceil(gap * 0.4));
      if (dispatchCount > 0) {
        suggestions.push({
          type: 'dispatch',
          type_name: '派遣人力',
          count: dispatchCount,
          priority: 2
        });
        remainingGap -= dispatchCount;
      }

      if (remainingGap > 0) {
        suggestions.push({
          type: 'parttime',
          type_name: '兼職人力',
          count: remainingGap,
          priority: 3
        });
      }
    }

    return {
      event,
      total_employees: totalEmployees,
      min_remain_count: minRemainCount,
      max_participants: maxParticipants,
      expected_participants: event.expected_participants,
      gap,
      external_staff_arranged: externalStaff.length,
      suggestions
    };
  },

  findNeedingWarning() {
    const db = getDatabase();
    const Config = require('./config');
    const warnDays = parseInt(Config.getLegalParam('ADVANCE_WARN_DAYS') || '30');

    const today = new Date();
    const warnDate = new Date(today);
    warnDate.setDate(warnDate.getDate() + warnDays);

    const sql = `
      SELECT * FROM group_events
      WHERE status = 'planned'
        AND event_date <= ?
        AND event_date >= ?
      ORDER BY event_date
    `;

    return db.prepare(sql).all(
      warnDate.toISOString().split('T')[0],
      today.toISOString().split('T')[0]
    );
  }
};

module.exports = GroupEvent;
