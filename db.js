const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

// Ensure data directory exists (override with DATA_DIR)
const dataDir = process.env.DATA_DIR ? path.resolve(__dirname, process.env.DATA_DIR) : path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'schedule.db');
const db = new DatabaseSync(dbPath);

// Enable WAL mode & reliable persistence
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
`);

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    visitor_name TEXT NOT NULL,
    visitor_company TEXT DEFAULT '',
    visitor_phone TEXT DEFAULT '',
    visitor_email TEXT DEFAULT '',
    date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    duration_minutes INTEGER DEFAULT 30,
    end_time TEXT NOT NULL,
    type TEXT DEFAULT 'office',
    location TEXT DEFAULT '',
    priority TEXT DEFAULT 'normal',
    status TEXT DEFAULT 'confirmed',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_date ON appointments(date);
  CREATE INDEX IF NOT EXISTS idx_status ON appointments(status);
`);

const VALID = {
  status: ['confirmed', 'pending', 'completed', 'cancelled'],
  priority: ['urgent', 'normal', 'low'],
  type: ['office', 'online', 'phone', 'external']
};

/**
 * Calculates the end time (HH:MM) of an appointment.
 * The result is capped at 23:59 so that appointments never wrap past midnight,
 * which would otherwise break string-based time comparisons in conflict checks.
 */
function calculateEndTime(startTime, durationMinutes) {
  if (!startTime) return '00:00';
  const [h, m] = startTime.split(':').map(Number);
  const duration = parseInt(durationMinutes, 10);
  const totalMinutes = Math.min(h * 60 + m + (Number.isFinite(duration) ? duration : 30), 23 * 60 + 59);
  const endH = Math.floor(totalMinutes / 60);
  const endM = totalMinutes % 60;
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
}

/** Returns a list of human-readable validation errors (empty if valid). */
function validateAppointment(data, { partial = false } = {}) {
  const errors = [];
  const required = ['title', 'visitor_name', 'date', 'start_time'];
  for (const key of required) {
    if (partial && data[key] === undefined) continue;
    if (!String(data[key] ?? '').trim()) errors.push(`${key} is required`);
  }
  if (data.date !== undefined && data.date && !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) errors.push('date must be YYYY-MM-DD');
  if (data.start_time !== undefined && data.start_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.start_time)) errors.push('start_time must be HH:MM');
  if (data.duration_minutes !== undefined && data.duration_minutes !== null) {
    const d = parseInt(data.duration_minutes, 10);
    if (!Number.isFinite(d) || d < 5 || d > 720) errors.push('duration_minutes must be between 5 and 720');
  }
  for (const key of ['status', 'priority', 'type']) {
    if (data[key] !== undefined && !VALID[key].includes(data[key])) errors.push(`invalid ${key}`);
  }
  return errors;
}

// Database operations
const dbOps = {
  // Get all with flexible filtering
  getAll({ date, from, to, month, year, search, status, priority } = {}) {
    let sql = 'SELECT * FROM appointments WHERE 1=1';
    const params = [];

    if (date) {
      sql += ' AND date = ?';
      params.push(date);
    } else if (from && to) {
      sql += ' AND date BETWEEN ? AND ?';
      params.push(from, to);
    } else if (month && year) {
      const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
      sql += ' AND date LIKE ?';
      params.push(`${monthPrefix}%`);
    } else if (year) {
      sql += ' AND date LIKE ?';
      params.push(`${year}%`);
    }

    if (status && status !== 'all') {
      sql += ' AND status = ?';
      params.push(status);
    }

    if (priority && priority !== 'all') {
      sql += ' AND priority = ?';
      params.push(priority);
    }

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      sql += ' AND (title LIKE ? OR visitor_name LIKE ? OR visitor_company LIKE ? OR visitor_phone LIKE ? OR notes LIKE ?)';
      params.push(term, term, term, term, term);
    }

    sql += ' ORDER BY date ASC, start_time ASC';

    const stmt = db.prepare(sql);
    return stmt.all(...params);
  },

  getById(id) {
    const stmt = db.prepare('SELECT * FROM appointments WHERE id = ?');
    return stmt.get(Number(id));
  },

  checkConflict(date, startTime, endTime, excludeId = null) {
    // Two intervals overlap when each one starts before the other ends.
    let sql = `
      SELECT * FROM appointments
      WHERE date = ?
        AND status != 'cancelled'
        AND start_time < ? AND end_time > ?
    `;
    const params = [date, endTime, startTime];

    if (excludeId) {
      sql += ' AND id != ?';
      params.push(Number(excludeId));
    }

    const stmt = db.prepare(sql);
    return stmt.all(...params);
  },

  create(data) {
    const duration = parseInt(data.duration_minutes || 30, 10);
    const endTime = data.end_time || calculateEndTime(data.start_time, duration);

    const stmt = db.prepare(`
      INSERT INTO appointments (
        title, visitor_name, visitor_company, visitor_phone, visitor_email,
        date, start_time, duration_minutes, end_time, type, location,
        priority, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const res = stmt.run(
      String(data.title || '').trim(),
      String(data.visitor_name || '').trim(),
      String(data.visitor_company || '').trim(),
      String(data.visitor_phone || '').trim(),
      String(data.visitor_email || '').trim(),
      String(data.date || '').trim(),
      String(data.start_time || '').trim(),
      duration,
      endTime,
      data.type || 'office',
      String(data.location || '').trim(),
      data.priority || 'normal',
      data.status || 'confirmed',
      String(data.notes || '').trim()
    );

    return this.getById(res.lastInsertRowid);
  },

  update(id, data) {
    const existing = this.getById(id);
    if (!existing) return null;

    const duration = (data.duration_minutes !== undefined && data.duration_minutes !== null)
      ? parseInt(data.duration_minutes, 10)
      : existing.duration_minutes;

    const startTime = data.start_time || existing.start_time;
    const endTime = data.end_time || calculateEndTime(startTime, duration);

    const stmt = db.prepare(`
      UPDATE appointments SET
        title = ?,
        visitor_name = ?,
        visitor_company = ?,
        visitor_phone = ?,
        visitor_email = ?,
        date = ?,
        start_time = ?,
        duration_minutes = ?,
        end_time = ?,
        type = ?,
        location = ?,
        priority = ?,
        status = ?,
        notes = ?,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);

    stmt.run(
      data.title !== undefined ? String(data.title).trim() : existing.title,
      data.visitor_name !== undefined ? String(data.visitor_name).trim() : existing.visitor_name,
      data.visitor_company !== undefined ? String(data.visitor_company).trim() : existing.visitor_company,
      data.visitor_phone !== undefined ? String(data.visitor_phone).trim() : existing.visitor_phone,
      data.visitor_email !== undefined ? String(data.visitor_email).trim() : existing.visitor_email,
      data.date !== undefined ? String(data.date).trim() : existing.date,
      startTime,
      duration,
      endTime,
      data.type !== undefined ? data.type : existing.type,
      data.location !== undefined ? String(data.location).trim() : existing.location,
      data.priority !== undefined ? data.priority : existing.priority,
      data.status !== undefined ? data.status : existing.status,
      data.notes !== undefined ? String(data.notes).trim() : existing.notes,
      Number(id)
    );

    return this.getById(id);
  },

  updateStatus(id, status) {
    const stmt = db.prepare(`
      UPDATE appointments 
      SET status = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `);
    const res = stmt.run(status, Number(id));
    if (res.changes === 0) return null;
    return this.getById(id);
  },

  delete(id) {
    const stmt = db.prepare('DELETE FROM appointments WHERE id = ?');
    const res = stmt.run(Number(id));
    return res.changes > 0;
  },

  clearAll() {
    db.exec('DELETE FROM appointments;');
    try {
      db.exec("DELETE FROM sqlite_sequence WHERE name='appointments';");
    } catch (_) {}
    return true;
  },

  getStats(selectedDate) {
    const now = new Date();
    const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const date = selectedDate || localToday;

    const todayTotal = db.prepare('SELECT COUNT(*) as c FROM appointments WHERE date = ?').get(date).c;
    const todayConfirmed = db.prepare("SELECT COUNT(*) as c FROM appointments WHERE date = ? AND status = 'confirmed'").get(date).c;
    const todayPending = db.prepare("SELECT COUNT(*) as c FROM appointments WHERE date = ? AND status = 'pending'").get(date).c;
    const todayCompleted = db.prepare("SELECT COUNT(*) as c FROM appointments WHERE date = ? AND status = 'completed'").get(date).c;
    const todayCancelled = db.prepare("SELECT COUNT(*) as c FROM appointments WHERE date = ? AND status = 'cancelled'").get(date).c;

    const allTotal = db.prepare('SELECT COUNT(*) as c FROM appointments').get().c;
    const allPending = db.prepare("SELECT COUNT(*) as c FROM appointments WHERE status = 'pending'").get().c;

    return {
      selectedDate: date,
      today: {
        total: todayTotal,
        confirmed: todayConfirmed,
        pending: todayPending,
        completed: todayCompleted,
        cancelled: todayCancelled
      },
      overall: {
        total: allTotal,
        pending: allPending
      }
    };
  }
};

module.exports = {
  dbOps,
  calculateEndTime,
  validateAppointment,
  VALID
};
