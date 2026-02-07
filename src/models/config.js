const { getDatabase } = require('../config/database');

const Config = {
  getLegalConfig() {
    const db = getDatabase();
    const rows = db.prepare('SELECT * FROM legal_config ORDER BY category, param_key').all();
    const config = {};
    for (const row of rows) {
      config[row.param_key] = row.param_value;
    }
    return config;
  },

  getLegalConfigList() {
    const db = getDatabase();
    return db.prepare('SELECT * FROM legal_config ORDER BY category, param_key').all();
  },

  getLegalParam(key) {
    const db = getDatabase();
    const row = db.prepare('SELECT param_value FROM legal_config WHERE param_key = ?').get(key);
    return row ? row.param_value : null;
  },

  updateLegalParam(key, value, description = null) {
    const db = getDatabase();
    const sql = description
      ? 'UPDATE legal_config SET param_value = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE param_key = ?'
      : 'UPDATE legal_config SET param_value = ?, updated_at = CURRENT_TIMESTAMP WHERE param_key = ?';

    const params = description ? [value, description, key] : [value, key];
    return db.prepare(sql).run(...params);
  },

  updateLegalParams(params) {
    const db = getDatabase();
    const stmt = db.prepare(`
      UPDATE legal_config
      SET param_value = ?, updated_at = CURRENT_TIMESTAMP
      WHERE param_key = ?
    `);

    const updateMany = db.transaction((items) => {
      for (const [key, value] of Object.entries(items)) {
        stmt.run(value.toString(), key);
      }
    });

    updateMany(params);
  },

  getWeightConfigs() {
    const db = getDatabase();
    return db.prepare('SELECT * FROM weight_config ORDER BY template_name').all();
  },

  getActiveWeightConfig() {
    const db = getDatabase();
    return db.prepare('SELECT * FROM weight_config WHERE is_active = 1').get();
  },

  setActiveWeightConfig(id) {
    const db = getDatabase();
    db.prepare('UPDATE weight_config SET is_active = 0').run();
    db.prepare('UPDATE weight_config SET is_active = 1 WHERE id = ?').run(id);
    return this.getActiveWeightConfig();
  },

  createWeightConfig(data) {
    const db = getDatabase();
    const stmt = db.prepare(`
      INSERT INTO weight_config (template_name, weight_shortage, weight_overtime, weight_fairness, weight_preference, weight_stability, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      data.template_name,
      data.weight_shortage || 100,
      data.weight_overtime || 40,
      data.weight_fairness || 40,
      data.weight_preference || 30,
      data.weight_stability || 20,
      data.is_active ? 1 : 0
    );

    return db.prepare('SELECT * FROM weight_config WHERE id = ?').get(result.lastInsertRowid);
  },

  updateWeightConfig(id, data) {
    const db = getDatabase();
    const fields = [];
    const values = [];

    if (data.template_name !== undefined) {
      fields.push('template_name = ?');
      values.push(data.template_name);
    }
    if (data.weight_shortage !== undefined) {
      fields.push('weight_shortage = ?');
      values.push(data.weight_shortage);
    }
    if (data.weight_overtime !== undefined) {
      fields.push('weight_overtime = ?');
      values.push(data.weight_overtime);
    }
    if (data.weight_fairness !== undefined) {
      fields.push('weight_fairness = ?');
      values.push(data.weight_fairness);
    }
    if (data.weight_preference !== undefined) {
      fields.push('weight_preference = ?');
      values.push(data.weight_preference);
    }
    if (data.weight_stability !== undefined) {
      fields.push('weight_stability = ?');
      values.push(data.weight_stability);
    }

    if (fields.length === 0) return db.prepare('SELECT * FROM weight_config WHERE id = ?').get(id);

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);

    db.prepare(`UPDATE weight_config SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return db.prepare('SELECT * FROM weight_config WHERE id = ?').get(id);
  }
};

module.exports = Config;
