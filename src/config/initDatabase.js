const { initDatabase } = require('./database');

async function init() {
  console.log('初始化資料庫...');

  const db = await initDatabase();

  // 建立員工表
  db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      hire_date DATE NOT NULL,
      resign_date DATE,
      skills TEXT DEFAULT '[]',
      shift_qualifications TEXT DEFAULT '[]',
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 建立班別表
  db.exec(`
    CREATE TABLE IF NOT EXISTS shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT DEFAULT 'regular' CHECK(type IN ('regular', 'split')),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      split_start_2 TEXT,
      split_end_2 TEXT,
      break_minutes INTEGER DEFAULT 0,
      work_hours REAL NOT NULL,
      required_skills TEXT DEFAULT '[]',
      color TEXT DEFAULT '#3B82F6',
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 建立排班表
  db.exec(`
    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL,
      shift_id INTEGER NOT NULL,
      work_date DATE NOT NULL,
      status TEXT DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'confirmed', 'completed', 'cancelled')),
      is_overtime INTEGER DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (employee_id) REFERENCES employees(id),
      FOREIGN KEY (shift_id) REFERENCES shifts(id),
      UNIQUE(employee_id, work_date)
    )
  `);

  // 建立請假表
  db.exec(`
    CREATE TABLE IF NOT EXISTS leaves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL,
      leave_type TEXT NOT NULL CHECK(leave_type IN ('bereavement', 'wedding', 'maternity', 'paternity', 'annual', 'personal', 'swap', 'sick')),
      priority TEXT NOT NULL CHECK(priority IN ('P0', 'P1', 'P2', 'P3', 'P4')),
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')),
      reason TEXT,
      approved_by INTEGER,
      approved_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (employee_id) REFERENCES employees(id)
    )
  `);

  // 建立人力需求表
  db.exec(`
    CREATE TABLE IF NOT EXISTS demands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      work_date DATE NOT NULL,
      shift_id INTEGER NOT NULL,
      min_count INTEGER NOT NULL DEFAULT 1,
      ideal_count INTEGER NOT NULL DEFAULT 1,
      max_count INTEGER NOT NULL DEFAULT 10,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (shift_id) REFERENCES shifts(id),
      UNIQUE(work_date, shift_id)
    )
  `);

  // 建立外部人力表
  db.exec(`
    CREATE TABLE IF NOT EXISTS external_staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('overtime', 'borrow', 'dispatch', 'parttime', 'standby')),
      name TEXT NOT NULL,
      source TEXT,
      work_date DATE NOT NULL,
      shift_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'confirmed', 'cancelled')),
      cost_per_hour REAL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (shift_id) REFERENCES shifts(id)
    )
  `);

  // 建立法規參數表
  db.exec(`
    CREATE TABLE IF NOT EXISTS legal_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      param_key TEXT UNIQUE NOT NULL,
      param_value TEXT NOT NULL,
      description TEXT,
      category TEXT DEFAULT 'general',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 建立權重配置表
  db.exec(`
    CREATE TABLE IF NOT EXISTS weight_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_name TEXT NOT NULL,
      weight_shortage REAL DEFAULT 100,
      weight_overtime REAL DEFAULT 40,
      weight_fairness REAL DEFAULT 40,
      weight_preference REAL DEFAULT 30,
      weight_stability REAL DEFAULT 20,
      is_active INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 建立團體活動表
  db.exec(`
    CREATE TABLE IF NOT EXISTS group_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      event_date DATE NOT NULL,
      end_date DATE,
      expected_participants INTEGER NOT NULL,
      min_remain_ratio REAL DEFAULT 0.2,
      status TEXT DEFAULT 'planned' CHECK(status IN ('planned', 'confirmed', 'completed', 'cancelled')),
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 插入預設法規參數（台灣勞基法）
  const defaultLegalParams = [
    { key: 'MIN_REST_HOURS', value: '11', desc: '輪班間隔最短時數', category: 'labor' },
    { key: 'MAX_CONSECUTIVE_DAYS', value: '6', desc: '連續工作最大天數', category: 'labor' },
    { key: 'REST_DAY_PER_7', value: '1', desc: '每7天至少休息天數', category: 'labor' },
    { key: 'HOLIDAY_PER_7', value: '1', desc: '每7天例假日', category: 'labor' },
    { key: 'MAX_WEEKLY_HOURS', value: '40', desc: '每週正常工時上限', category: 'labor' },
    { key: 'MAX_MONTHLY_OT', value: '46', desc: '每月加班上限', category: 'labor' },
    { key: 'FLEX_WORK_TYPE', value: '0', desc: '變形工時週期(0/2/4/8)', category: 'labor' },
    { key: 'SPLIT_MIN_BREAK', value: '120', desc: '分段班中間休息最短(分鐘)', category: 'split' },
    { key: 'SPLIT_MAX_TOTAL_HOURS', value: '8', desc: '分段班總工時上限', category: 'split' },
    { key: 'SPLIT_REST_TO_NEXT', value: '11', desc: '分段班隔日間隔(小時)', category: 'split' },
    { key: 'MIN_REMAIN_RATIO', value: '0.2', desc: '團體活動最低留守比例', category: 'staffing' },
    { key: 'ADVANCE_WARN_DAYS', value: '30', desc: '團體活動提前預警天數', category: 'staffing' },
    { key: 'EXT_STAFF_MAX_RATIO', value: '0.5', desc: '外部人力佔比上限', category: 'staffing' }
  ];

  const insertParam = db.prepare(`
    INSERT OR IGNORE INTO legal_config (param_key, param_value, description, category)
    VALUES (?, ?, ?, ?)
  `);

  for (const param of defaultLegalParams) {
    insertParam.run(param.key, param.value, param.desc, param.category);
  }

  // 插入預設權重配置模板
  const defaultWeights = [
    { name: '成本優先', shortage: 100, overtime: 50, fairness: 10, preference: 5, stability: 10, active: 0 },
    { name: '服務品質優先', shortage: 200, overtime: 30, fairness: 20, preference: 10, stability: 15, active: 0 },
    { name: '員工滿意優先', shortage: 80, overtime: 20, fairness: 50, preference: 40, stability: 30, active: 0 },
    { name: '公平至上', shortage: 100, overtime: 30, fairness: 100, preference: 20, stability: 20, active: 0 },
    { name: '彈性平衡', shortage: 100, overtime: 40, fairness: 40, preference: 30, stability: 20, active: 1 }
  ];

  const insertWeight = db.prepare(`
    INSERT OR IGNORE INTO weight_config (template_name, weight_shortage, weight_overtime, weight_fairness, weight_preference, weight_stability, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const w of defaultWeights) {
    insertWeight.run(w.name, w.shortage, w.overtime, w.fairness, w.preference, w.stability, w.active);
  }

  // 插入預設班別
  const defaultShifts = [
    { name: '早班', type: 'regular', start: '08:00', end: '16:00', hours: 8, color: '#3B82F6' },
    { name: '中班', type: 'regular', start: '12:00', end: '20:00', hours: 8, color: '#F59E0B' },
    { name: '晚班', type: 'regular', start: '16:00', end: '24:00', hours: 8, color: '#EC4899' },
    { name: '分段班A', type: 'split', start: '10:00', end: '14:00', split_start_2: '17:00', split_end_2: '21:00', break: 180, hours: 8, color: '#8B5CF6' }
  ];

  const insertShift = db.prepare(`
    INSERT OR IGNORE INTO shifts (name, type, start_time, end_time, split_start_2, split_end_2, break_minutes, work_hours, color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const s of defaultShifts) {
    insertShift.run(s.name, s.type, s.start, s.end, s.split_start_2 || null, s.split_end_2 || null, s.break || 0, s.hours, s.color);
  }

  console.log('資料庫初始化完成！');
  console.log('- 已建立所有資料表');
  console.log('- 已插入預設法規參數（台灣勞基法）');
  console.log('- 已插入預設權重配置模板');
  console.log('- 已插入預設班別（早班、中班、晚班、分段班A）');

  db.close();
}

init().catch(console.error);
