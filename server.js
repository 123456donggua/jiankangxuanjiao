const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

const app = express();

// 配置（支持环境变量）
const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'icu-admin-2024';

// 数据目录
const DATA_DIR = path.join(__dirname, 'data');
const SUBMISSIONS_DIR = path.join(DATA_DIR, 'submissions');
const SIGNATURES_DIR = path.join(DATA_DIR, 'signatures');
const RECYCLE_DIR = path.join(DATA_DIR, 'recycle');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

[DATA_DIR, SUBMISSIONS_DIR, SIGNATURES_DIR, RECYCLE_DIR, UPLOADS_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Middleware
app.use(express.json({ limit: '10mb' }));

// CORS 允许跨域（适配内网穿透、代理等场景）
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, X-Admin-Token');
  res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

// 安全头部 (helmet 自动设置 CSP, HSTS, X-Frame-Options 等)
app.use(helmet({
  contentSecurityPolicy: false, // 禁用 CSP，因为用了内联样式
  crossOriginResourcePolicy: { policy: 'same-site' }
}));

// 提交接口限流（每个 IP 每分钟最多 10 次提交）
const submitLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { success: false, message: '提交过于频繁，请稍后再试' },
  standardHeaders: true,
  legacyHeaders: false,
});

// 管理后台认证中间件
function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (token !== ADMIN_TOKEN) {
    return res.status(401).json({ success: false, message: '未授权访问' });
  }
  next();
}

// 安全校验：确保文件名不含路径遍历字符
function safeFilename(name) {
  const base = path.basename(name);
  // 只允许字母、数字、连字符、下划线、点
  if (!/^[\w.-]+$/.test(base)) {
    return null;
  }
  return base;
}

// ============ API 路由 ============

// 提交宣教签字（带限流）
app.post('/api/submit', submitLimiter, (req, res) => {
  try {
    const { patientSignData, familyMemberName, familySignData, content } = req.body;

    if (!patientSignData || !familyMemberName || !familySignData) {
      return res.json({ success: false, message: '请完成所有签字' });
    }

    // 服务端输入校验
    const relation = String(familyMemberName).trim();
    if (relation.length < 1 || relation.length > 20) {
      return res.json({ success: false, message: '家属关系长度不合法' });
    }
    // 只允许中英文、数字和常见标点
    if (!/^[一-龥a-zA-Z0-9·,，、\s-]+$/.test(relation)) {
      return res.json({ success: false, message: '家属关系包含非法字符' });
    }

    // 校验 base64 图片数据格式
    if (typeof patientSignData !== 'string' || typeof familySignData !== 'string') {
      return res.json({ success: false, message: '签字数据格式不合法' });
    }

    const timestamp = Date.now();
    const recordId = `ICU-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    // 保存患者签字图片
    const patientSignFile = `${recordId}-patient.png`;
    const patientSignPath = path.join(SIGNATURES_DIR, patientSignFile);
    const patientBuffer = Buffer.from(patientSignData.replace(/^data:image\/\w+;base64,/, ''), 'base64');
    fs.writeFileSync(patientSignPath, patientBuffer);

    // 保存家属签字图片
    const familySignFile = `${recordId}-family.png`;
    const familySignPath = path.join(SIGNATURES_DIR, familySignFile);
    const familyBuffer = Buffer.from(familySignData.replace(/^data:image\/\w+;base64,/, ''), 'base64');
    fs.writeFileSync(familySignPath, familyBuffer);

    // 保存记录数据
    const record = {
      id: recordId,
      patientSigned: true,
      familyMemberName,
      familySigned: true,
      content: content || [],
      patientSignFile,
      familySignFile,
      createTime: new Date().toISOString(),
      updateTime: new Date().toISOString()
    };

    const recordFile = path.join(SUBMISSIONS_DIR, `${recordId}.json`);
    fs.writeFileSync(recordFile, JSON.stringify(record, null, 2), 'utf8');

    console.log(`[保存] 记录 ${recordId} 已保存`);
    res.json({ success: true, message: '提交成功', id: recordId });
  } catch (err) {
    console.error('[错误] 提交失败:', err);
    res.status(500).json({ success: false, message: '提交失败: ' + err.message });
  }
});

// 获取所有记录（需要管理员认证）
app.get('/api/records', requireAdmin, (req, res) => {
  try {
    const files = fs.readdirSync(SUBMISSIONS_DIR).filter(f => f.endsWith('.json'));
    const records = files.map(f => {
      const data = JSON.parse(fs.readFileSync(path.join(SUBMISSIONS_DIR, f), 'utf8'));
      return data;
    }).sort((a, b) => new Date(b.createTime) - new Date(a.createTime));

    res.json({ success: true, records });
  } catch (err) {
    console.error('[错误] 获取记录失败:', err);
    res.status(500).json({ success: false, message: '获取记录失败' });
  }
});

// 获取单条记录详情（需要管理员认证）
app.get('/api/records/:id', requireAdmin, (req, res) => {
  try {
    const filePath = path.join(SUBMISSIONS_DIR, `${req.params.id}.json`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: '记录不存在' });
    }
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    // 读取签字图片Base64
    if (data.patientSignFile) {
      const signPath = path.join(SIGNATURES_DIR, data.patientSignFile);
      if (fs.existsSync(signPath)) {
        data.patientSignBase64 = fs.readFileSync(signPath, 'base64');
      }
    }
    if (data.familySignFile) {
      const signPath = path.join(SIGNATURES_DIR, data.familySignFile);
      if (fs.existsSync(signPath)) {
        data.familySignBase64 = fs.readFileSync(signPath, 'base64');
      }
    }

    res.json({ success: true, record: data });
  } catch (err) {
    console.error('[错误] 获取记录详情失败:', err);
    res.status(500).json({ success: false, message: '获取记录详情失败' });
  }
});

// 下载单条记录（需要管理员认证）
app.get('/api/download/:id', requireAdmin, (req, res) => {
  try {
    const filePath = path.join(SUBMISSIONS_DIR, `${req.params.id}.json`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: '记录不存在' });
    }

    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    // 嵌入签字图片
    if (data.patientSignFile) {
      const signPath = path.join(SIGNATURES_DIR, data.patientSignFile);
      if (fs.existsSync(signPath)) {
        data.patientSignBase64 = fs.readFileSync(signPath, 'base64');
      }
    }
    if (data.familySignFile) {
      const signPath = path.join(SIGNATURES_DIR, data.familySignFile);
      if (fs.existsSync(signPath)) {
        data.familySignBase64 = fs.readFileSync(signPath, 'base64');
      }
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.id}.json"`);
    res.json(data);
  } catch (err) {
    console.error('[错误] 下载失败:', err);
    res.status(500).json({ success: false, message: '下载失败' });
  }
});

// 批量下载所有记录（需要管理员认证）
app.get('/api/download-all', requireAdmin, (req, res) => {
  try {
    const files = fs.readdirSync(SUBMISSIONS_DIR).filter(f => f.endsWith('.json'));
    const records = files.map(f => {
      const data = JSON.parse(fs.readFileSync(path.join(SUBMISSIONS_DIR, f), 'utf8'));
      // 嵌入签字图片
      if (data.patientSignFile) {
        const signPath = path.join(SIGNATURES_DIR, data.patientSignFile);
        if (fs.existsSync(signPath)) {
          data.patientSignBase64 = fs.readFileSync(signPath, 'base64');
        }
      }
      if (data.familySignFile) {
        const signPath = path.join(SIGNATURES_DIR, data.familySignFile);
        if (fs.existsSync(signPath)) {
          data.familySignBase64 = fs.readFileSync(signPath, 'base64');
        }
      }
      return data;
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="all-icu-records-${Date.now()}.json"`);
    res.json(records);
  } catch (err) {
    console.error('[错误] 批量下载失败:', err);
    res.status(500).json({ success: false, message: '批量下载失败' });
  }
});

// 删除记录（需要管理员认证）
app.delete('/api/records/:id', requireAdmin, (req, res) => {
  try {
    const filePath = path.join(SUBMISSIONS_DIR, `${req.params.id}.json`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: '记录不存在' });
    }

    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    // 删除签字文件
    if (data.patientSignFile) {
      const sp = path.join(SIGNATURES_DIR, data.patientSignFile);
      if (fs.existsSync(sp)) fs.unlinkSync(sp);
    }
    if (data.familySignFile) {
      const sp = path.join(SIGNATURES_DIR, data.familySignFile);
      if (fs.existsSync(sp)) fs.unlinkSync(sp);
    }

    // 标记删除并移入回收站
    data.deleted = true;
    data.deletedTime = new Date().toISOString();
    const recyclePath = path.join(RECYCLE_DIR, `${req.params.id}.json`);
    fs.writeFileSync(recyclePath, JSON.stringify(data, null, 2), 'utf8');

    // 删除原文件
    fs.unlinkSync(filePath);

    console.log(`[删除] 记录 ${req.params.id} 已永久删除（回收站备份: ${recyclePath}）`);
    res.json({ success: true, message: '记录已永久删除' });
  } catch (err) {
    console.error('[错误] 删除失败:', err);
    res.status(500).json({ success: false, message: '删除失败' });
  }
});

// 获取签字图片（不需要管理员认证——仅图片，无敏感信息）
app.get('/api/signature/:filename', (req, res) => {
  const safe = safeFilename(req.params.filename);
  if (!safe) {
    return res.status(400).json({ success: false, message: '文件名不合法' });
  }
  const filePath = path.join(SIGNATURES_DIR, safe);
  // 使用 path.resolve 防止路径穿越
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(SIGNATURES_DIR))) {
    return res.status(403).json({ success: false, message: '访问被拒绝' });
  }
  if (!fs.existsSync(resolved)) {
    return res.status(404).json({ success: false, message: '签字图片不存在' });
  }
  res.sendFile(resolved);
});

// 静默清理长时间挂起的连接
app.use((req, res) => {
  res.status(404).json({ success: false, message: '接口不存在' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`✓ ICU 患者宣教签字系统已启动`);
  console.log(`  宣教页面: http://localhost:${PORT}`);
  console.log(`  管理后台: http://localhost:${PORT}/admin.html`);
  console.log(`  数据目录: ${DATA_DIR}`);
});
