// All /api/... routes used by the dashboard pages.
const express = require('express');
const db = require('../db');
const s = require('../services');

const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const managerOnly = (req) => { if (req.user.role !== 'manager') throw new s.AppError('Only the Building Manager can do this.', 403); };

// ---------- login (demo: password check only, no sessions) ----------
router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const u = await db.one('SELECT id, name, email, mobile, role FROM users WHERE email = ? AND password = ?', [email || '', password || '']);
  if (!u) throw new s.AppError('Wrong email or password.', 401);
  res.json(u);
}));
router.get('/demo-users', wrap(async (req, res) => {
  res.json(await db.q("SELECT id, name, email, role FROM users ORDER BY FIELD(role, 'manager', 'tenant', 'flat_owner', 'shop_owner'), id"));
}));

// every route below needs the logged-in user (sent by the browser in the x-user-id header)
router.use(wrap(async (req, res, next) => {
  const u = await db.one('SELECT id, name, email, mobile, role FROM users WHERE id = ?', [req.get('x-user-id') || 0]);
  if (!u) throw new s.AppError('Please log in again.', 401);
  req.user = u; next();
}));

// ---------- overview ----------
router.get('/overview', wrap(async (req, res) => {
  const u = req.user;
  const premises = await s.premisesFor(u);
  const ids = premises.map(p => p.id);
  const L = s.inList(ids);
  const meters = await db.q(`SELECT m.*, p.number FROM meters m JOIN premises p ON p.id = m.premises_id WHERE m.premises_id IN (${L}) ORDER BY p.number`, ids);
  const unpaid = await db.q(`SELECT b.*, p.number, p.type AS ptype FROM bills b JOIN premises p ON p.id = b.premises_id
    WHERE b.status = 'unpaid' AND b.premises_id IN (${L}) ORDER BY b.due_date, p.number`, ids);
  const notes = u.role === 'manager'   // the manager sees the latest alerts sent to everyone
    ? await db.q('SELECT n.*, usr.name AS recipient FROM notifications n JOIN users usr ON usr.id = n.user_id ORDER BY n.id DESC LIMIT 15')
    : await db.q('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 15', [u.id]);
  const month = s.monthOf();
  const collected = (await db.one(`SELECT COALESCE(SUM(pay.amount),0) AS s FROM payments pay JOIN bills b ON b.id = pay.bill_id
    WHERE pay.status = 'verified' AND pay.paid_at LIKE ? AND b.premises_id IN (${L})`, [month + '%', ...ids])).s;
  res.json({ user: u, month, premises, meters, unpaid, notifications: notes, collected,
    unpaidTotal: unpaid.reduce((t, b) => t + b.amount + b.late_fee, 0),
    lowMeters: meters.filter(m => m.status === 'Low balance').length });
}));

// ---------- flats & shops ----------
router.get('/premises', wrap(async (req, res) => {
  const list = await s.premisesFor(req.user);
  const users = await db.q('SELECT id, name, role FROM users');
  const name = id => (users.find(x => x.id === id) || {}).name || null;
  res.json(list.map(p => ({ ...p, owner: name(p.owner_id), occupant: name(p.occupant_id) })));
}));
router.post('/premises', wrap(async (req, res) => {
  managerOnly(req);
  const b = req.body;
  if (!b.number || !['flat', 'shop'].includes(b.type)) throw new s.AppError('Enter the flat/shop number and type.');
  if (await db.one('SELECT id FROM premises WHERE number = ?', [b.number])) throw new s.AppError(`${b.number} already exists.`);
  const r = await db.q('INSERT INTO premises (number, type, floor, area, occupants, rent, service_charge, owner_id, occupant_id) VALUES (?,?,?,?,?,?,?,?,?)',
    [b.number, b.type, +b.floor || 0, +b.area || 0, +b.occupants || 0, +b.rent || 0, +b.service_charge || 0, b.owner_id || null, b.occupant_id || null]);
  res.json({ id: r.insertId });
}));
router.get('/users', wrap(async (req, res) => {
  managerOnly(req);
  res.json(await db.q('SELECT id, name, email, mobile, role FROM users ORDER BY role, name'));
}));

// ---------- meters ----------
router.get('/meters', wrap(async (req, res) => {
  const ids = await s.premisesIds(req.user);
  res.json(await db.q(`SELECT m.*, p.number, p.type AS ptype FROM meters m JOIN premises p ON p.id = m.premises_id
    WHERE m.premises_id IN (${s.inList(ids)}) ORDER BY p.number, m.utility`, ids));
}));
router.post('/meters', wrap(async (req, res) => {
  const b = req.body;
  const ids = await s.premisesIds(req.user);
  if (!ids.includes(+b.premises_id)) throw new s.AppError('Choose one of your flats or shops.');
  if (!b.meter_number) throw new s.AppError('Enter the meter number.');
  if (await db.one('SELECT id FROM meters WHERE meter_number = ?', [b.meter_number])) throw new s.AppError('This meter number is already registered.');
  const prepaid = b.payment_type === 'prepaid';
  const r = await db.q('INSERT INTO meters (premises_id, meter_number, utility, payment_type, provider, low_level, remaining_units, consumption, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [+b.premises_id, b.meter_number, b.utility === 'gas' ? 'gas' : 'electricity', prepaid ? 'prepaid' : 'postpaid', b.provider || 'DPDC',
      prepaid ? +b.low_level || 20 : 0, prepaid ? 100 : null, prepaid ? 0 : null, 'Active', s.nowStr()]);
  res.json({ id: r.insertId });
}));
const ownMeter = async (req) => {
  const ids = await s.premisesIds(req.user);
  const m = await db.one('SELECT * FROM meters WHERE id = ?', [req.params.id]);
  if (!m || !ids.includes(m.premises_id)) throw new s.AppError('Meter not found.', 404);
};
router.post('/meters/:id/refresh', wrap(async (req, res) => { await ownMeter(req); res.json(await s.refreshMeter(req.params.id)); }));
router.post('/meters/:id/recharge', wrap(async (req, res) => { await ownMeter(req); res.json(await s.rechargeMeter(req.params.id, req.body.units)); }));

// ---------- bills ----------
router.get('/bills', wrap(async (req, res) => {
  const ids = await s.premisesIds(req.user);
  const st = req.query.status;
  const cond = st === 'paid' || st === 'unpaid' ? 'AND b.status = ?' : '';
  res.json(await db.q(`SELECT b.*, p.number, p.type AS ptype FROM bills b JOIN premises p ON p.id = b.premises_id
    WHERE b.premises_id IN (${s.inList(ids)}) ${cond} ORDER BY b.month DESC, p.number, b.type`, cond ? [...ids, st] : ids));
}));
router.post('/bills/generate', wrap(async (req, res) => { managerOnly(req); res.json({ created: await s.generateMonthlyBills(req.body.month) }); }));
router.post('/bills/import-postpaid', wrap(async (req, res) => { managerOnly(req); res.json({ created: await s.importPostpaidBills(req.body.month || s.monthOf()) }); }));
router.post('/daily-check', wrap(async (req, res) => { managerOnly(req); res.json(await s.dailyCheck()); }));

// ---------- shared water & generator fuel ----------
router.get('/shared', wrap(async (req, res) => {
  const records = await db.q('SELECT * FROM shared_expenses ORDER BY month DESC');
  const ids = await s.premisesIds(req.user);
  const shares = await db.q(`SELECT b.*, p.number FROM bills b JOIN premises p ON p.id = b.premises_id
    WHERE b.type = 'shared' AND b.premises_id IN (${s.inList(ids)}) ORDER BY b.month DESC, p.number`, ids);
  res.json({ records, shares });
}));
router.post('/shared/preview', wrap(async (req, res) => {
  const { water, fuel, rule } = req.body;
  res.json(await s.splitShared(+water || 0, +fuel || 0, rule || 'equal'));
}));
router.post('/shared', wrap(async (req, res) => {
  managerOnly(req);
  const { month, water, fuel, rule } = req.body;
  res.json(await s.saveShared(month, +water, +fuel, rule || 'equal'));
}));

// ---------- payments & receipts ----------
router.post('/payments', wrap(async (req, res) => {
  const { bill_id, method, simulate_failure } = req.body;
  res.json(await s.payBill(req.user, +bill_id, method, !!simulate_failure));
}));
router.get('/payments', wrap(async (req, res) => {
  const ids = await s.premisesIds(req.user);
  res.json(await db.q(`SELECT pay.*, b.type, b.month, p.number, p.type AS ptype, u.name AS payer, r.receipt_no
    FROM payments pay JOIN bills b ON b.id = pay.bill_id JOIN premises p ON p.id = b.premises_id
    JOIN users u ON u.id = pay.user_id LEFT JOIN receipts r ON r.payment_id = pay.id
    WHERE b.premises_id IN (${s.inList(ids)}) ORDER BY pay.paid_at DESC, pay.id DESC`, ids));
}));
router.get('/receipts/:paymentId', wrap(async (req, res) => {
  const r = await s.receipt(req.params.paymentId);
  if (!r) throw new s.AppError('Receipt not found.', 404);
  res.json(r);
}));

// ---------- notifications ----------
router.get('/notifications', wrap(async (req, res) => {
  res.json(await db.q('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 200', [req.user.id]));
}));

// ---------- reports & expenses ----------
router.get('/report', wrap(async (req, res) => {
  if (!['manager', 'flat_owner'].includes(req.user.role)) throw new s.AppError('Reports are for the manager and flat owners.', 403);
  res.json(await s.report(req.query.month || s.monthOf(), req.user));
}));
router.post('/expenses', wrap(async (req, res) => {
  managerOnly(req);
  const { month, category, amount } = req.body;
  if (!month || !category || !(+amount > 0)) throw new s.AppError('Enter month, category and amount.');
  await db.q('INSERT INTO expenses (month, category, amount) VALUES (?,?,?)', [month, category, +amount]);
  res.json({ ok: true });
}));

// ---------- errors ----------
router.use((err, req, res, next) => {
  if (!(err instanceof s.AppError)) console.error(err);
  res.status(err.status || 500).json({ error: err instanceof s.AppError ? err.message : 'Something went wrong on the server.' });
});

module.exports = router;
