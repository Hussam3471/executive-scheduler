/**
 * Seeds the database with FAKE demo appointments around the current week.
 * Usage: npm run seed   (add --keep to append instead of clearing existing data)
 *
 * All names, companies, phone numbers and e-mails below are fictional.
 */
const path = require('node:path');
const fs = require('node:fs');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const { dbOps } = require('../db.js');

const keep = process.argv.includes('--keep');

function isoDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const demo = [
  // Today
  { day: 0, start_time: '09:00', duration_minutes: 30, title: 'اجتماع الإدارة الأسبوعي', visitor_name: 'فريق الإدارة', visitor_company: 'الإدارة العليا', type: 'office', location: 'قاعة الاجتماعات A', priority: 'normal', status: 'completed', notes: 'مراجعة مؤشرات الأداء للربع الحالي.' },
  { day: 0, start_time: '10:00', duration_minutes: 60, title: 'مناقشة عقد التوريد السنوي', visitor_name: 'م. سامر حداد', visitor_company: 'شركة المثال للتوريدات', visitor_phone: '+1 555 0101', visitor_email: 'samer@example.com', type: 'office', location: 'مكتب المدير', priority: 'urgent', status: 'confirmed', notes: 'تحضير نسخة العقد المعدلة وجدول الأسعار.' },
  { day: 0, start_time: '11:30', duration_minutes: 30, title: 'مقابلة مرشح لوظيفة محلل بيانات', visitor_name: 'ليلى منصور', visitor_company: 'مرشح خارجي', visitor_phone: '+1 555 0102', type: 'online', location: 'https://meet.example.com/abc-defg', priority: 'normal', status: 'confirmed' },
  { day: 0, start_time: '13:00', duration_minutes: 45, title: 'عرض تقديمي لحلول التحول الرقمي', visitor_name: 'د. كريم العلي', visitor_company: 'Demo Tech Solutions', visitor_phone: '+1 555 0103', visitor_email: 'karim@demo-tech.example', type: 'office', location: 'قاعة العروض', priority: 'normal', status: 'pending', notes: 'بانتظار تأكيد الحضور من الطرف الآخر.' },
  { day: 0, start_time: '13:30', duration_minutes: 30, title: 'مكالمة متابعة مع البنك', visitor_name: 'أ. رنا يوسف', visitor_company: 'بنك المثال', visitor_phone: '+1 555 0104', type: 'phone', priority: 'urgent', status: 'confirmed', notes: 'متداخل مع العرض التقديمي — مثال على كشف التعارض.' },
  { day: 0, start_time: '15:00', duration_minutes: 60, title: 'زيارة ميدانية لمستودع الشركة', visitor_name: 'فريق العمليات', visitor_company: 'قسم العمليات', type: 'external', location: 'المستودع الرئيسي', priority: 'low', status: 'confirmed' },
  { day: 0, start_time: '17:00', duration_minutes: 30, title: 'توقيع مذكرة تفاهم', visitor_name: 'أ. عمر الشامي', visitor_company: 'مؤسسة الأفق للاستشارات', visitor_phone: '+1 555 0105', type: 'office', location: 'مكتب المدير', priority: 'normal', status: 'cancelled' },
  // Rest of the week
  { day: 1, start_time: '09:30', duration_minutes: 60, title: 'مراجعة الميزانية التشغيلية', visitor_name: 'أ. هالة سليمان', visitor_company: 'الإدارة المالية', type: 'office', priority: 'urgent', status: 'confirmed' },
  { day: 1, start_time: '12:00', duration_minutes: 30, title: 'مكالمة مع شريك دولي', visitor_name: 'Mr. John Carter', visitor_company: 'Global Partners Ltd.', visitor_phone: '+44 20 7946 0000', type: 'online', location: 'Zoom', priority: 'normal', status: 'pending' },
  { day: 2, start_time: '10:00', duration_minutes: 90, title: 'ورشة تخطيط استراتيجي', visitor_name: 'رؤساء الأقسام', visitor_company: 'جميع الأقسام', type: 'office', location: 'قاعة الاجتماعات B', priority: 'normal', status: 'confirmed' },
  { day: 3, start_time: '11:00', duration_minutes: 30, title: 'لقاء مع وفد عميل جديد', visitor_name: 'أ. نور الدين', visitor_company: 'شركة النموذج التجارية', visitor_phone: '+1 555 0106', type: 'office', priority: 'urgent', status: 'confirmed' },
  { day: 4, start_time: '14:00', duration_minutes: 45, title: 'متابعة مشروع تطوير الموقع', visitor_name: 'فريق التطوير', visitor_company: 'قسم تقنية المعلومات', type: 'online', priority: 'low', status: 'pending' },
  { day: -1, start_time: '10:30', duration_minutes: 60, title: 'اجتماع مجلس الإدارة', visitor_name: 'أعضاء المجلس', visitor_company: 'مجلس الإدارة', type: 'office', priority: 'urgent', status: 'completed' },
  { day: -2, start_time: '13:00', duration_minutes: 30, title: 'مقابلة صحفية', visitor_name: 'أ. سلمى خليل', visitor_company: 'مجلة الأعمال (مثال)', visitor_phone: '+1 555 0107', type: 'phone', priority: 'low', status: 'completed' },
  { day: 7, start_time: '09:00', duration_minutes: 60, title: 'مراجعة نتائج الربع', visitor_name: 'الإدارة المالية', visitor_company: 'الإدارة المالية', type: 'office', priority: 'normal', status: 'confirmed' },
  { day: 10, start_time: '16:00', duration_minutes: 30, title: 'تجديد عقد الصيانة', visitor_name: 'م. باسل نجار', visitor_company: 'شركة الصيانة المثالية', visitor_phone: '+1 555 0108', type: 'office', priority: 'low', status: 'pending' }
];

if (!keep) dbOps.clearAll();
for (const { day, ...appt } of demo) {
  dbOps.create({ ...appt, date: isoDate(day) });
}
console.log(`Seeded ${demo.length} demo appointments${keep ? ' (appended)' : ''}.`);
