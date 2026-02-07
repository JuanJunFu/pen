const express = require('express');
const cors = require('cors');
const { initDatabase } = require('./config/database');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

// 路由
const employeesRouter = require('./routes/employees');
const shiftsRouter = require('./routes/shifts');
const schedulesRouter = require('./routes/schedules');
const leavesRouter = require('./routes/leaves');
const demandsRouter = require('./routes/demands');
const externalStaffRouter = require('./routes/externalStaff');
const configRouter = require('./routes/config');
const groupEventsRouter = require('./routes/groupEvents');
const staffingRouter = require('./routes/staffing');

const app = express();
const PORT = process.env.PORT || 3000;

// 中間件
app.use(cors());
app.use(express.json());

// API 路由
app.use('/api/employees', employeesRouter);
app.use('/api/shifts', shiftsRouter);
app.use('/api/schedules', schedulesRouter);
app.use('/api/leaves', leavesRouter);
app.use('/api/demands', demandsRouter);
app.use('/api/external-staff', externalStaffRouter);
app.use('/api/config', configRouter);
app.use('/api/group-events', groupEventsRouter);
app.use('/api/staffing', staffingRouter);

// 根路由 - API 文件
app.get('/', (req, res) => {
  res.json({
    name: '排班系統 API',
    version: '1.0.0',
    description: '基於 Node.js + Express + SQLite 的排班系統 MVP',
    endpoints: {
      employees: {
        'GET /api/employees': '取得員工列表',
        'GET /api/employees/available?date=YYYY-MM-DD': '取得指定日期可用員工',
        'GET /api/employees/:id': '取得單一員工',
        'POST /api/employees': '新增員工',
        'PUT /api/employees/:id': '更新員工',
        'DELETE /api/employees/:id': '刪除員工（軟刪除）'
      },
      shifts: {
        'GET /api/shifts': '取得班別列表',
        'GET /api/shifts/:id': '取得單一班別',
        'POST /api/shifts': '新增班別（支援分段班）',
        'PUT /api/shifts/:id': '更新班別',
        'DELETE /api/shifts/:id': '刪除班別（軟刪除）'
      },
      schedules: {
        'GET /api/schedules': '取得排班列表',
        'GET /api/schedules/calendar': '取得日曆格式排班',
        'GET /api/schedules/date/:date': '取得指定日期排班',
        'POST /api/schedules': '新增排班（含約束檢查）',
        'POST /api/schedules/batch': '批次新增排班',
        'POST /api/schedules/validate': '驗證排班（不新增）',
        'PUT /api/schedules/:id': '更新排班',
        'DELETE /api/schedules/:id': '刪除排班'
      },
      leaves: {
        'GET /api/leaves': '取得請假列表',
        'GET /api/leaves/pending': '取得待審核請假（含衝突檢查）',
        'GET /api/leaves/types': '取得假別類型資訊',
        'GET /api/leaves/conflicts/:date': '檢查日期人力衝突',
        'POST /api/leaves': '申請請假（P0/P1 自動核准）',
        'PUT /api/leaves/:id/approve': '核准請假',
        'PUT /api/leaves/:id/reject': '駁回請假',
        'PUT /api/leaves/:id/cancel': '取消請假'
      },
      demands: {
        'GET /api/demands': '取得人力需求列表',
        'GET /api/demands/gaps': '取得人力缺口',
        'GET /api/demands/status/:date': '取得指定日期人力統計',
        'POST /api/demands': '設定人力需求',
        'POST /api/demands/batch': '批次設定需求',
        'DELETE /api/demands/:date/:shiftId': '刪除需求'
      },
      externalStaff: {
        'GET /api/external-staff': '取得外部人力列表',
        'GET /api/external-staff/types': '取得外部人力類型',
        'GET /api/external-staff/ratio': '取得外部人力佔比',
        'GET /api/external-staff/suggestion/:date': '取得補位策略建議',
        'POST /api/external-staff': '申請外部人力',
        'PUT /api/external-staff/:id/approve': '核准申請',
        'PUT /api/external-staff/:id/confirm': '確認到位',
        'PUT /api/external-staff/:id/cancel': '取消'
      },
      config: {
        'GET /api/config/legal': '取得法規參數',
        'GET /api/config/legal/list': '取得法規參數列表（含說明）',
        'PUT /api/config/legal': '更新法規參數',
        'GET /api/config/weights': '取得權重配置列表',
        'GET /api/config/weights/active': '取得啟用中的權重配置',
        'POST /api/config/weights': '新增權重配置',
        'PUT /api/config/weights/:id/activate': '啟用權重配置'
      },
      groupEvents: {
        'GET /api/group-events': '取得團體活動列表',
        'GET /api/group-events/warnings': '取得需預警的活動',
        'GET /api/group-events/:id/staffing': '取得活動人力需求',
        'POST /api/group-events': '新增團體活動',
        'PUT /api/group-events/:id': '更新團體活動',
        'DELETE /api/group-events/:id': '刪除團體活動'
      },
      staffing: {
        'GET /api/staffing/dashboard': '人力調度儀表板',
        'GET /api/staffing/minimum-mode/:date': '檢查最小營運模式',
        'GET /api/staffing/available-overtime/:date': '取得可加班員工'
      }
    },
    features: [
      '員工管理（技能、班別資格）',
      '班別設定（含分段班驗證）',
      '排班管理（約束檢查：輪班間隔、連續工作、週工時）',
      '請假系統（P0-P4 優先等級自動處理）',
      '人力需求與缺口計算',
      '外部人力調度（借調、派遣、兼職）',
      '法規參數配置（台灣勞基法）',
      '權重配置模板',
      '團體活動人力規劃'
    ]
  });
});

// 健康檢查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 處理
app.use(notFoundHandler);

// 錯誤處理
app.use(errorHandler);

// 啟動伺服器
async function start() {
  try {
    // 初始化資料庫
    await initDatabase();
    console.log('資料庫連接成功');

    app.listen(PORT, () => {
      console.log(`
╔══════════════════════════════════════════════════════════╗
║                  排班系統 API 伺服器                       ║
╠══════════════════════════════════════════════════════════╣
║  版本: 1.0.0                                              ║
║  埠號: ${PORT}                                              ║
║  API 文件: http://localhost:${PORT}/                        ║
╚══════════════════════════════════════════════════════════╝

首次使用請執行: npm run init-db
      `);
    });
  } catch (error) {
    console.error('啟動失敗:', error);
    process.exit(1);
  }
}

start();

module.exports = app;
