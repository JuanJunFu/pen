const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '../../data/scheduling.db');

let db = null;

/**
 * 資料庫包裝器 - 提供與 better-sqlite3 相似的同步 API
 */
class Database {
  constructor(sqlJsDb) {
    this.db = sqlJsDb;
  }

  /**
   * 執行 SQL（無回傳值）
   */
  exec(sql) {
    this.db.run(sql);
    this._save();
  }

  /**
   * 設定 pragma
   */
  pragma(pragma) {
    this.db.run(`PRAGMA ${pragma}`);
  }

  /**
   * 準備 SQL 語句
   */
  prepare(sql) {
    const self = this;
    return {
      sql,
      /**
       * 執行並取得所有結果
       */
      all(...params) {
        try {
          const stmt = self.db.prepare(sql);
          stmt.bind(params.length > 0 ? params : undefined);
          const results = [];
          while (stmt.step()) {
            const row = stmt.getAsObject();
            results.push(row);
          }
          stmt.free();
          return results;
        } catch (e) {
          console.error('SQL Error:', sql, params, e.message);
          throw e;
        }
      },

      /**
       * 執行並取得單一結果
       */
      get(...params) {
        try {
          const stmt = self.db.prepare(sql);
          stmt.bind(params.length > 0 ? params : undefined);
          let result = null;
          if (stmt.step()) {
            result = stmt.getAsObject();
          }
          stmt.free();
          return result;
        } catch (e) {
          console.error('SQL Error:', sql, params, e.message);
          throw e;
        }
      },

      /**
       * 執行 INSERT/UPDATE/DELETE
       */
      run(...params) {
        try {
          const stmt = self.db.prepare(sql);
          stmt.bind(params.length > 0 ? params : undefined);
          stmt.step();
          stmt.free();

          const changes = self.db.getRowsModified();
          const lastId = self.db.exec("SELECT last_insert_rowid()")[0]?.values[0]?.[0] || 0;

          self._save();

          return {
            changes,
            lastInsertRowid: lastId
          };
        } catch (e) {
          console.error('SQL Error:', sql, params, e.message);
          throw e;
        }
      }
    };
  }

  /**
   * 建立交易
   */
  transaction(fn) {
    const self = this;
    return function(...args) {
      self.db.run('BEGIN TRANSACTION');
      try {
        const result = fn(...args);
        self.db.run('COMMIT');
        self._save();
        return result;
      } catch (e) {
        self.db.run('ROLLBACK');
        throw e;
      }
    };
  }

  /**
   * 關閉資料庫
   */
  close() {
    this._save();
    this.db.close();
  }

  /**
   * 儲存資料庫到檔案
   */
  _save() {
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

/**
 * 初始化資料庫（異步）
 */
async function initDatabase() {
  if (db) return db;

  const SQL = await initSqlJs();

  // 確保資料夾存在
  const dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  // 載入或建立資料庫
  let sqlJsDb;
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    sqlJsDb = new SQL.Database(fileBuffer);
  } else {
    sqlJsDb = new SQL.Database();
  }

  db = new Database(sqlJsDb);
  db.pragma('foreign_keys = ON');

  return db;
}

/**
 * 取得資料庫實例（同步，需先呼叫 initDatabase）
 */
function getDatabase() {
  if (!db) {
    throw new Error('資料庫尚未初始化，請先呼叫 initDatabase()');
  }
  return db;
}

module.exports = {
  initDatabase,
  getDatabase
};
