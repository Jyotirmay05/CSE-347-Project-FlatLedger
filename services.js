// FlatLedger business logic: billing, shared charges, meters, payments, notifications.
// DPDC/DESCO meter data and bKash/Nagad payments are SIMULATED in this prototype.
const db = require('./db');
const config = require('./config');

// ---------- small helpers ----------
const pad = n => String(n).padStart(2, '0');
function nowStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function today() { return nowStr().slice(0, 10); }
function monthOf(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function addMonths(month, k) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + k, 1);
  return monthOf(d);
}
function dueDate(month) { return `${month}-${pad(config.dueDay)}`; }
function monthName(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });
}
const taka = n => '৳' + Math.round(n).toLocaleString('en-US');
const round = n => Math.round(n);
const BILL_LABEL = { rent: 'Rent', service: 'Service charge', shared: 'Shared water & generator', electricity: 'Electricity (postpaid)', gas: 'Gas (postpaid)' };

class AppError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

// ---------- notifications (SMS + Email + in-app, simulated) ----------
async function notify(userId, type, message, channels = ['SMS', 'Email']) {
  if (!userId) return;
  for (const ch of channels.concat('In-app')) {
    await db.q('INSERT INTO notifications (user_id, channel, type, message, created_at) VALUES (?,?,?,?,?)',
      [userId, ch, type, message, nowStr()]);
  }
}

// ---------- access: which premises can this user see? ----------
async function premisesFor(user) {
  if (user.role === 'manager') return db.q('SELECT * FROM premises ORDER BY type, number');
  if (user.role === 'flat_owner') return db.q('SELECT * FROM premises WHERE owner_id = ? ORDER BY number', [user.id]);
  return db.q('SELECT * FROM premises WHERE occupant_id = ? ORDER BY number', [user.id]);
}
async function premisesIds(user) { return (await premisesFor(user)).map(p => p.id); }
function inList(ids) { return ids.length ? ids.map(() => '?').join(',') : 'NULL'; }

// ---------- shared utility charges ----------
// Splits water bill + generator fuel among FLATS by the chosen rule.
async function splitShared(water, fuel, rule) {
  const flats = await db.q("SELECT * FROM premises WHERE type = 'flat' ORDER BY number");
  const total = Number(water) + Number(fuel);
  const weight = f => rule === 'occupant' ? f.occupants : rule === 'area' ? f.area : 1;
  const sum = flats.reduce((s, f) => s + weight(f), 0) || 1;
  return flats.map(f => ({ premises_id: f.id, number: f.number, occupants: f.occupants, area: f.area, share: round(total * weight(f) / sum) }));
}

async function saveShared(month, water, fuel, rule) {
  if (!month || !(water >= 0) || !(fuel >= 0)) throw new AppError('Enter month, water bill and generator fuel.');
  if (await db.one('SELECT id FROM shared_expenses WHERE month = ?', [month])) throw new AppError(`Shared charges for ${monthName(month)} are already recorded.`);
  await db.q('INSERT INTO shared_expenses (month, water, fuel, rule, created_at) VALUES (?,?,?,?,?)', [month, water, fuel, rule, nowStr()]);
  const shares = await splitShared(water, fuel, rule);
  for (const s of shares) {
    await db.q('INSERT INTO bills (premises_id, month, type, amount, due_date, note) VALUES (?,?,?,?,?,?)',
      [s.premises_id, month, 'shared', s.share, dueDate(month), `Water ${taka(water)} + fuel ${taka(fuel)}, split by ${rule}`]);
    const p = await db.one('SELECT * FROM premises WHERE id = ?', [s.premises_id]);
    await notify(p.occupant_id || p.owner_id, 'Bill', `Shared water & generator charge for Flat ${p.number} (${monthName(month)}): ${taka(s.share)}, due ${dueDate(month)}.`);
  }
  return shares;
}

// ---------- monthly billing ----------
async function generateMonthlyBills(month) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw new AppError('Choose a month.');
  // occupied flats/shops pay rent + service charge; a vacant one only pays the service charge (billed to its owner)
  const all = await db.q('SELECT * FROM premises');
  let created = 0;
  for (const p of all) {
    const items = p.occupant_id ? [['rent', p.rent], ['service', p.service_charge]] : [['service', p.service_charge]];
    let total = 0;
    for (const [type, amount] of items) {
      if (!amount) continue;
      if (await db.one('SELECT id FROM bills WHERE premises_id = ? AND month = ? AND type = ?', [p.id, month, type])) continue;
      await db.q('INSERT INTO bills (premises_id, month, type, amount, due_date) VALUES (?,?,?,?,?)', [p.id, month, type, amount, dueDate(month)]);
      created++; total += amount;
    }
    if (total) await notify(p.occupant_id || p.owner_id, 'Bill', `${p.type === 'flat' ? 'Flat' : 'Shop'} ${p.number}: ${monthName(month)} ${p.occupant_id ? 'rent and service charge' : 'service charge'} ${taka(total)} generated, due ${dueDate(month)}.`);
  }
  return created;
}

// Simulated import of postpaid electricity/gas bills from DPDC / DESCO / Titas Gas
async function importPostpaidBills(month) {
  const meters = await db.q("SELECT m.*, p.number, p.occupant_id FROM meters m JOIN premises p ON p.id = m.premises_id WHERE m.payment_type = 'postpaid'");
  let created = 0;
  for (const m of meters) {
    if (await db.one('SELECT id FROM bills WHERE premises_id = ? AND month = ? AND type = ?', [m.premises_id, month, m.utility])) continue;
    const amount = m.utility === 'gas' ? 1080 : 600 + Math.round(Math.random() * 1400);
    await db.q('INSERT INTO bills (premises_id, month, type, amount, due_date, note) VALUES (?,?,?,?,?,?)',
      [m.premises_id, month, m.utility, amount, dueDate(month), `Meter ${m.meter_number} (${m.provider}, simulated)`]);
    await notify(m.occupant_id, 'Bill', `New postpaid ${m.utility} bill for ${m.number}: ${taka(amount)}, due ${dueDate(month)}.`);
    created++;
  }
  return created;
}

// ---------- prepaid meter monitoring (simulated provider feed) ----------
async function refreshMeter(meterId) {
  const m = await db.one('SELECT m.*, p.number, p.occupant_id FROM meters m JOIN premises p ON p.id = m.premises_id WHERE m.id = ?', [meterId]);
  if (!m) throw new AppError('Meter not found.', 404);
  if (m.payment_type !== 'prepaid') throw new AppError('Only prepaid meters report remaining units.');
  const used = 3 + Math.round(Math.random() * 12);           // units used since last check
  const remaining = Math.max(0, (m.remaining_units || 0) - used);
  const low = remaining <= m.low_level;
  await db.q('UPDATE meters SET remaining_units = ?, consumption = ?, status = ?, updated_at = ? WHERE id = ?',
    [remaining, (m.consumption || 0) + used, low ? 'Low balance' : 'Active', nowStr(), m.id]);
  if (low && m.status !== 'Low balance') {
    await notify(m.occupant_id, 'Low balance', `Low prepaid balance: ${m.number} meter ${m.meter_number} has ${remaining} units left (alert level ${m.low_level}). Please recharge.`);
  }
  return { remaining, used, low };
}

async function rechargeMeter(meterId, units) {
  units = Number(units);
  if (!(units > 0)) throw new AppError('Enter the units to recharge.');
  const m = await db.one('SELECT m.*, p.number, p.occupant_id FROM meters m JOIN premises p ON p.id = m.premises_id WHERE m.id = ?', [meterId]);
  if (!m || m.payment_type !== 'prepaid') throw new AppError('Prepaid meter not found.', 404);
  const remaining = (m.remaining_units || 0) + units;
  await db.q('UPDATE meters SET remaining_units = ?, status = ?, updated_at = ? WHERE id = ?',
    [remaining, remaining <= m.low_level ? 'Low balance' : 'Active', nowStr(), m.id]);
  await notify(m.occupant_id, 'Recharge', `Meter ${m.meter_number} (${m.number}) recharged with ${units} units. Remaining: ${remaining} units.`, ['SMS']);
  return { remaining };
}

// ---------- payments ----------
async function payBill(user, billId, method, simulateFailure = false, when = new Date()) {
  const bill = await db.one('SELECT b.*, p.number, p.type AS ptype, p.occupant_id, p.owner_id FROM bills b JOIN premises p ON p.id = b.premises_id WHERE b.id = ?', [billId]);
  if (!bill) throw new AppError('Bill not found.', 404);
  if (bill.status === 'paid') throw new AppError('This bill is already paid.');
  if (!['bkash', 'nagad', 'bank', 'cash'].includes(method)) throw new AppError('Choose a payment method.');
  if (method === 'cash' && user.role !== 'manager') throw new AppError('Cash payments are recorded by the Building Manager.');
  const payer = bill.occupant_id || bill.owner_id;            // a vacant flat's bills are paid by its owner
  if (user.role !== 'manager' && payer !== user.id) throw new AppError('You can only pay bills of your own flat or shop.', 403);

  const amount = bill.amount + bill.late_fee;
  const prefix = { bkash: 'BK', nagad: 'NG', bank: 'BN', cash: 'CS' }[method];
  const txn = prefix + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  const verified = method === 'cash' || !simulateFailure;     // simulated provider verification
  const res = await db.q('INSERT INTO payments (bill_id, user_id, amount, method, transaction_id, status, paid_at) VALUES (?,?,?,?,?,?,?)',
    [bill.id, payer, amount, method, txn, verified ? 'verified' : 'failed', nowStr(when)]);
  const where = `${bill.ptype === 'flat' ? 'Flat' : 'Shop'} ${bill.number}`;
  if (!verified) {
    await notify(payer, 'Payment failed', `Payment of ${taka(amount)} for ${where} ${BILL_LABEL[bill.type]} (${monthName(bill.month)}) could not be verified. Txn ${txn}. Please try again.`);
    return { ok: false, transaction_id: txn, amount };
  }
  await db.q("UPDATE bills SET status = 'paid' WHERE id = ?", [bill.id]);
  const count = (await db.one('SELECT COUNT(*) AS n FROM receipts')).n + 1;
  const receiptNo = `FL-${monthOf(when).replace('-', '')}-${String(count).padStart(4, '0')}`;
  await db.q('INSERT INTO receipts (payment_id, receipt_no, issued_at) VALUES (?,?,?)', [res.insertId, receiptNo, nowStr(when)]);
  await notify(payer, 'Payment', `Payment received: ${taka(amount)} for ${where} ${BILL_LABEL[bill.type]} (${monthName(bill.month)}) via ${method.toUpperCase()}. Receipt ${receiptNo}, Txn ${txn}.`);
  return { ok: true, payment_id: res.insertId, receipt_no: receiptNo, transaction_id: txn, amount };
}

async function receipt(paymentId) {
  return db.one(`SELECT r.receipt_no, r.issued_at, pay.amount, pay.method, pay.transaction_id, pay.status,
      b.type, b.month, b.amount AS bill_amount, b.late_fee, p.number, p.type AS ptype, u.name AS payer
    FROM receipts r JOIN payments pay ON pay.id = r.payment_id JOIN bills b ON b.id = pay.bill_id
    JOIN premises p ON p.id = b.premises_id JOIN users u ON u.id = pay.user_id WHERE r.payment_id = ?`, [paymentId]);
}

// ---------- daily check: reminders + late fees (manager) ----------
async function dailyCheck() {
  const t = today();
  const soon = nowStr(new Date(Date.now() + config.reminderDaysBefore * 86400000)).slice(0, 10);
  const unpaid = await db.q(`SELECT b.*, p.number, p.type AS ptype, p.occupant_id, p.owner_id FROM bills b
    JOIN premises p ON p.id = b.premises_id WHERE b.status = 'unpaid'`);
  let reminders = 0, lateFees = 0;
  for (const b of unpaid) {
    const where = `${b.ptype === 'flat' ? 'Flat' : 'Shop'} ${b.number}`;
    if (b.due_date < t) {
      if (!b.late_fee) {
        const fee = round(b.amount * config.lateFeePercent / 100);
        await db.q('UPDATE bills SET late_fee = ? WHERE id = ?', [fee, b.id]);
        await notify(b.occupant_id || b.owner_id, 'Overdue', `${where} ${BILL_LABEL[b.type]} (${monthName(b.month)}) is overdue. Late fee ${taka(fee)} added. Total due ${taka(b.amount + fee)}.`);
        if (b.owner_id && b.owner_id !== b.occupant_id) await notify(b.owner_id, 'Overdue', `${where}: ${BILL_LABEL[b.type]} (${monthName(b.month)}) is overdue.`, ['Email']);
        lateFees++;
      }
    } else if (b.due_date <= soon) {
      await notify(b.occupant_id || b.owner_id, 'Reminder', `Reminder: ${where} ${BILL_LABEL[b.type]} ${taka(b.amount)} is due on ${b.due_date}.`);
      reminders++;
    }
  }
  // refresh all prepaid meters from the (simulated) provider
  const prepaid = await db.q("SELECT id FROM meters WHERE payment_type = 'prepaid'");
  for (const m of prepaid) await refreshMeter(m.id);
  return { reminders, lateFees, metersChecked: prepaid.length };
}

// ---------- report ----------
async function report(month, user) {
  const ids = await premisesIds(user);
  const collected = (await db.one(`SELECT COALESCE(SUM(pay.amount),0) AS s FROM payments pay JOIN bills b ON b.id = pay.bill_id
    WHERE pay.status = 'verified' AND pay.paid_at LIKE ? AND b.premises_id IN (${inList(ids)})`, [month + '%', ...ids])).s;
  const byType = await db.q(`SELECT b.type, COALESCE(SUM(pay.amount),0) AS total FROM payments pay JOIN bills b ON b.id = pay.bill_id
    WHERE pay.status = 'verified' AND pay.paid_at LIKE ? AND b.premises_id IN (${inList(ids)}) GROUP BY b.type`, [month + '%', ...ids]);
  const unpaid = (await db.one(`SELECT COALESCE(SUM(amount + late_fee),0) AS s FROM bills WHERE status = 'unpaid' AND premises_id IN (${inList(ids)})`, ids)).s;
  const expenses = user.role === 'manager' ? await db.q('SELECT * FROM expenses WHERE month = ? ORDER BY id', [month]) : [];
  const shared = await db.one('SELECT * FROM shared_expenses WHERE month = ?', [month]);
  const expenseTotal = expenses.reduce((s, e) => s + e.amount, 0) + (shared && user.role === 'manager' ? shared.water + shared.fuel : 0);
  return { month, collected, byType, unpaid, expenses, shared, expenseTotal };
}

module.exports = {
  AppError, notify, premisesFor, premisesIds, inList, splitShared, saveShared, generateMonthlyBills, importPostpaidBills,
  refreshMeter, rechargeMeter, payBill, receipt, dailyCheck, report, monthOf, addMonths, monthName, nowStr, today, BILL_LABEL
};
