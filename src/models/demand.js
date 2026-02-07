const { getDatabase } = require('../config/database');

const Demand = {
  findAll(options = {}) {
    const db = getDatabase();
    let sql = `
      SELECT d.*, s.name as shift_name, s.color as shift_color
      FROM demands d
      LEFT JOIN shifts s ON d.shift_id = s.id
      WHERE 1=1
    `;
    const params = [];

    if (options.startDate) {
      sql += ' AND d.work_date >= ?';
      params.push(options.startDate);
    }
    if (options.endDate) {
      sql += ' AND d.work_date <= ?';
      params.push(options.endDate);
    }
    if (options.shiftId) {
      sql += ' AND d.shift_id = ?';
      params.push(options.shiftId);
    }

    sql += ' ORDER BY d.work_date, s.start_time';

    return db.prepare(sql).all(...params);
  },

  findByDateAndShift(workDate, shiftId) {
    const db = getDatabase();
    const sql = `
      SELECT d.*, s.name as shift_name
      FROM demands d
      LEFT JOIN shifts s ON d.shift_id = s.id
      WHERE d.work_date = ? AND d.shift_id = ?
    `;
    return db.prepare(sql).get(workDate, shiftId);
  },

  findByDate(workDate) {
    const db = getDatabase();
    const sql = `
      SELECT d.*, s.name as shift_name, s.color as shift_color
      FROM demands d
      LEFT JOIN shifts s ON d.shift_id = s.id
      WHERE d.work_date = ?
      ORDER BY s.start_time
    `;
    return db.prepare(sql).all(workDate);
  },

  upsert(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO demands (work_date, shift_id, min_count, ideal_count, max_count)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(work_date, shift_id) DO UPDATE SET
        min_count = excluded.min_count,
        ideal_count = excluded.ideal_count,
        max_count = excluded.max_count,
        updated_at = CURRENT_TIMESTAMP
    `);

    stmt.run(
      data.work_date,
      data.shift_id,
      data.min_count || 1,
      data.ideal_count || data.min_count || 1,
      data.max_count || 10
    );

    return this.findByDateAndShift(data.work_date, data.shift_id);
  },

  upsertBatch(demands) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO demands (work_date, shift_id, min_count, ideal_count, max_count)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(work_date, shift_id) DO UPDATE SET
        min_count = excluded.min_count,
        ideal_count = excluded.ideal_count,
        max_count = excluded.max_count,
        updated_at = CURRENT_TIMESTAMP
    `);

    const upsertMany = db.transaction((items) => {
      for (const item of items) {
        stmt.run(
          item.work_date,
          item.shift_id,
          item.min_count || 1,
          item.ideal_count || item.min_count || 1,
          item.max_count || 10
        );
      }
    });

    upsertMany(demands);
  },

  delete(workDate, shiftId) {
    const db = getDatabase();
    return db.prepare('DELETE FROM demands WHERE work_date = ? AND shift_id = ?').run(workDate, shiftId);
  },

  calculateGaps(startDate, endDate) {
    const Schedule = require('./schedule');
    const demands = this.findAll({ startDate, endDate });
    const gaps = [];

    for (const demand of demands) {
      const scheduledCount = Schedule.countByDateAndShift(demand.work_date)
        .find(s => s.shift_id === demand.shift_id)?.count || 0;

      const gap = demand.min_count - scheduledCount;

      if (gap > 0) {
        gaps.push({
          work_date: demand.work_date,
          shift_id: demand.shift_id,
          shift_name: demand.shift_name,
          min_count: demand.min_count,
          scheduled_count: scheduledCount,
          gap
        });
      }
    }

    return gaps;
  },

  getStaffingStatus(workDate) {
    const Schedule = require('./schedule');
    const Leave = require('./leave');
    const ExternalStaff = require('./externalStaff');

    const demands = this.findByDate(workDate);
    const schedules = Schedule.countByDateAndShift(workDate);
    const leaveCount = Leave.countByDate(workDate);
    const externalCount = ExternalStaff.countByDate(workDate);

    const result = demands.map(demand => {
      const scheduled = schedules.find(s => s.shift_id === demand.shift_id)?.count || 0;
      const gap = demand.min_count - scheduled;

      return {
        shift_id: demand.shift_id,
        shift_name: demand.shift_name,
        shift_color: demand.shift_color,
        min_count: demand.min_count,
        ideal_count: demand.ideal_count,
        max_count: demand.max_count,
        scheduled_count: scheduled,
        gap: gap > 0 ? gap : 0,
        status: scheduled >= demand.ideal_count ? 'ok' : (scheduled >= demand.min_count ? 'warning' : 'critical')
      };
    });

    return {
      date: workDate,
      leave_count: leaveCount,
      external_count: externalCount,
      shifts: result,
      total_gap: result.reduce((sum, r) => sum + r.gap, 0)
    };
  }
};

module.exports = Demand;
