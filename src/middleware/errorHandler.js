/**
 * 統一錯誤處理中間件
 */
function errorHandler(err, req, res, next) {
  console.error('Error:', err);

  // Joi 驗證錯誤
  if (err.isJoi) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: '資料驗證失敗',
        details: err.details.map(d => ({
          field: d.path.join('.'),
          message: d.message
        }))
      }
    });
  }

  // SQLite 錯誤
  if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({
      success: false,
      error: {
        code: 'DUPLICATE_ERROR',
        message: '資料重複',
        details: err.message
      }
    });
  }

  if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'REFERENCE_ERROR',
        message: '參照的資料不存在',
        details: err.message
      }
    });
  }

  // 自定義業務錯誤
  if (err.statusCode) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code || 'BUSINESS_ERROR',
        message: err.message,
        details: err.details || null
      }
    });
  }

  // 未知錯誤
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: '伺服器內部錯誤',
      details: process.env.NODE_ENV === 'development' ? err.message : null
    }
  });
}

/**
 * 建立業務錯誤
 */
class BusinessError extends Error {
  constructor(message, code = 'BUSINESS_ERROR', statusCode = 400, details = null) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

/**
 * 404 處理
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `找不到路徑: ${req.method} ${req.path}`
    }
  });
}

module.exports = {
  errorHandler,
  BusinessError,
  notFoundHandler
};
