const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Load optional .env file (Node 21.7+ built-in, no dotenv dependency needed)
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const express = require('express');
const QRCode = require('qrcode');
const { dbOps, calculateEndTime, validateAppointment, VALID } = require('./db.js');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const OFFICE_NAME = process.env.OFFICE_NAME || 'مكتب المدير التنفيذي';

// LAN IP Detection
const VIRTUAL = /(vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|tailscale|zerotier|hamachi|vpn|tap|tun|bluetooth)/i;
function isPrivate(ip) {
  return /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

function getLanUrls() {
  const list = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const score = (VIRTUAL.test(name) ? 0 : 2) + (isPrivate(a.address) ? 1 : 0) + (/^192\.168\./.test(a.address) ? 0.5 : 0);
      list.push({ name, ip: a.address, url: `http://${a.address}:${PORT}`, score });
    }
  }
  list.sort((x, y) => y.score - x.score);
  return list.map(({ score, ...rest }, i) => ({ ...rest, primary: i === 0 }));
}

// Middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// API Routes

// Public UI configuration (office name shown in the header / print sheet)
app.get('/api/config', (req, res) => {
  res.json({ success: true, officeName: OFFICE_NAME });
});

// 0. Network Info & QR Code for LAN access
app.get('/api/network-info', async (req, res) => {
  try {
    const urls = getLanUrls();
    const primary = urls[0]?.url || `http://localhost:${PORT}`;
    const qrDataUrl = await QRCode.toDataURL(primary, {
      margin: 2,
      width: 260,
      color: {
        dark: '#1e1b4b',
        light: '#ffffff'
      }
    });

    res.json({
      success: true,
      port: PORT,
      localUrl: `http://localhost:${PORT}`,
      primaryUrl: primary,
      urls,
      qrDataUrl
    });
  } catch (err) {
    console.error('Error generating network info:', err);
    res.status(500).json({ success: false, error: 'فشل استخراج معلومات الشبكة' });
  }
});

// 1. Get appointments with filters
app.get('/api/appointments', (req, res) => {
  try {
    const { date, from, to, month, year, search, status, priority } = req.query;
    const appointments = dbOps.getAll({ date, from, to, month, year, search, status, priority });
    res.json({ success: true, count: appointments.length, data: appointments });
  } catch (err) {
    console.error('Error fetching appointments:', err);
    res.status(500).json({ success: false, error: 'حدث خطأ أثناء جلب المواعيد' });
  }
});

// 2. Get single appointment
app.get('/api/appointments/:id', (req, res) => {
  try {
    const item = dbOps.getById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, error: 'الموعد غير موجود' });
    }
    res.json({ success: true, data: item });
  } catch (err) {
    res.status(500).json({ success: false, error: 'حدث خطأ في النظام' });
  }
});

// 3. Conflict check endpoint
app.get('/api/check-conflict', (req, res) => {
  try {
    const { date, start_time, duration_minutes = 30, exclude_id } = req.query;
    if (!date || !start_time) {
      return res.json({ hasConflict: false, conflicts: [] });
    }

    const endTime = calculateEndTime(start_time, duration_minutes);
    const conflicts = dbOps.checkConflict(date, start_time, endTime, exclude_id);

    res.json({
      hasConflict: conflicts.length > 0,
      conflicts
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'فشل فحص التعارض' });
  }
});

// 4. Create appointment
app.post('/api/appointments', (req, res) => {
  try {
    const { title, visitor_name, date, start_time } = req.body;

    if (!title || !visitor_name || !date || !start_time) {
      return res.status(400).json({
        success: false,
        error: 'الرجاء ملء الحقول الإلزامية: عنوان الموعد، اسم الزائر، التاريخ، ووقت البدء'
      });
    }

    const errors = validateAppointment(req.body);
    if (errors.length) {
      return res.status(400).json({ success: false, error: 'بيانات غير صالحة', details: errors });
    }

    const duration = parseInt(req.body.duration_minutes || 30, 10);
    const endTime = calculateEndTime(start_time, duration);

    const conflicts = dbOps.checkConflict(date, start_time, endTime);

    const created = dbOps.create({
      ...req.body,
      duration_minutes: duration,
      end_time: endTime
    });

    res.status(201).json({
      success: true,
      message: 'تمت إضافة الموعد بنجاح',
      data: created,
      hasConflict: conflicts.length > 0,
      conflicts
    });
  } catch (err) {
    console.error('Error creating appointment:', err);
    res.status(500).json({ success: false, error: 'فشل حفظ الموعد في قاعدة البيانات' });
  }
});

// 5. Update appointment
app.put('/api/appointments/:id', (req, res) => {
  try {
    const existing = dbOps.getById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'الموعد غير موجود' });
    }

    const errors = validateAppointment(req.body, { partial: true });
    if (errors.length) {
      return res.status(400).json({ success: false, error: 'بيانات غير صالحة', details: errors });
    }

    const updated = dbOps.update(req.params.id, req.body);
    const conflicts = dbOps.checkConflict(updated.date, updated.start_time, updated.end_time, updated.id);
    res.json({
      success: true,
      message: 'تم تحديث بيانات الموعد بنجاح',
      data: updated,
      hasConflict: conflicts.length > 0,
      conflicts
    });
  } catch (err) {
    console.error('Error updating appointment:', err);
    res.status(500).json({ success: false, error: 'فشل تحديث الموعد' });
  }
});

// 6. Fast Status update
app.patch('/api/appointments/:id/status', (req, res) => {
  try {
    const { status } = req.body;
    if (!VALID.status.includes(status)) {
      return res.status(400).json({ success: false, error: 'حالة غير صالحة' });
    }

    const updated = dbOps.updateStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'الموعد غير موجود' });
    }

    res.json({
      success: true,
      message: 'تم تحديث حالة الموعد بنجاح',
      data: updated
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'فشل تحديث الحالة' });
  }
});

// 7. Delete appointment
app.delete('/api/appointments/:id', (req, res) => {
  try {
    const deleted = dbOps.delete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'الموعد غير موجود' });
    }
    res.json({ success: true, message: 'تم حذف الموعد نهائياً' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'فشل حذف الموعد' });
  }
});

// 8. Stats summary
app.get('/api/stats', (req, res) => {
  try {
    const { date } = req.query;
    const stats = dbOps.getStats(date);
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, error: 'فشل جلب الإحصائيات' });
  }
});

// 9. Export to CSV (Arabic UTF-8 with BOM for Excel)
app.get('/api/export/csv', (req, res) => {
  try {
    const { date, status, priority, search } = req.query;
    const list = dbOps.getAll({ date, status, priority, search });

    const statusMap = {
      confirmed: 'مؤكد',
      pending: 'قيد الانتظار',
      completed: 'مكتمل',
      cancelled: 'ملغي'
    };

    const typeMap = {
      office: 'حضوري بالمكتب',
      online: 'اجتماع أونلاين',
      phone: 'اتصال هاتفي',
      external: 'لقاء خارجي'
    };

    const priorityMap = {
      urgent: 'عاجل ومهم',
      normal: 'عادي',
      low: 'منخفض'
    };

    const headers = [
      'رقم الموعد',
      'عنوان الموعد',
      'اسم الزائر',
      'الجهة / الشركة',
      'الهاتف',
      'البريد الإلكتروني',
      'التاريخ',
      'وقت البدء',
      'وقت الانتهاء',
      'المدة (دقيقة)',
      'نوع اللقاء',
      'المكان / الرابط',
      'الأهمية',
      'الحالة',
      'ملاحظات'
    ];

    const escapeCSV = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    let csvContent = '\uFEFF';
    csvContent += headers.map(escapeCSV).join(',') + '\r\n';

    list.forEach(item => {
      const row = [
        item.id,
        item.title,
        item.visitor_name,
        item.visitor_company,
        item.visitor_phone,
        item.visitor_email,
        item.date,
        item.start_time,
        item.end_time,
        item.duration_minutes,
        typeMap[item.type] || item.type,
        item.location,
        priorityMap[item.priority] || item.priority,
        statusMap[item.status] || item.status,
        item.notes
      ];
      csvContent += row.map(escapeCSV).join(',') + '\r\n';
    });

    const filename = `appointments_${date || 'all'}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.send(csvContent);
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).send('حدث خطأ أثناء تصدير البيانات');
  }
});

// Unknown API routes return a JSON 404 instead of the SPA shell
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

// Fallback to index.html for SPA
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Listen on all interfaces by default so phones on the same LAN can connect
app.listen(PORT, HOST, () => {
  const lanList = getLanUrls();
  console.log('\n=============================================================');
  console.log('  Executive Scheduler is running');
  console.log('=============================================================');
  console.log(`  Local:  http://localhost:${PORT}`);
  for (const u of lanList) {
    console.log(`  LAN:    ${u.url}   (${u.name})${u.primary ? '  <- primary' : ''}`);
  }
  console.log('-------------------------------------------------------------');
  console.log('  Open the app from any device on the same network, or click');
  console.log('  the "Mobile" button in the header to show a QR code.');
  console.log('=============================================================\n');
});