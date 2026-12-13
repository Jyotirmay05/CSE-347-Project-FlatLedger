// Sample data for the demo. Runs automatically the first time the server starts
// (or when you run "npm run reset-db"). All demo passwords are: 1234
module.exports = async function seed(db) {
  const s = require('../services');
  const ins = async (sql, p) => (await db.q(sql, p)).insertId;

  const user = (name, email, mobile, role) =>
    ins('INSERT INTO users (name, email, mobile, password, role) VALUES (?,?,?,?,?)', [name, email, mobile, '1234', role]);
  const rahim = await user('Rahim Uddin', 'manager@flatledger.com', '01711000001', 'manager');
  const salma = await user('Salma Akter', 'salma@flatledger.com', '01711000002', 'tenant');
  const tanvir = await user('Tanvir Hasan', 'tanvir@flatledger.com', '01711000003', 'tenant');
  const nusrat = await user('Nusrat Jahan', 'nusrat@flatledger.com', '01711000004', 'tenant');
  const karim = await user('Karim Chowdhury', 'karim@flatledger.com', '01711000005', 'flat_owner');
  const farhana = await user('Farhana Islam', 'farhana@flatledger.com', '01711000006', 'flat_owner');
  const jamal = await user('Jamal Hossain', 'jamal@flatledger.com', '01711000007', 'shop_owner');
  const rafiq = await user('Rafiq Mia', 'rafiq@flatledger.com', '01711000008', 'shop_owner');

  const prem = (number, type, floor, area, occ, rent, sc, owner, occupant) =>
    ins('INSERT INTO premises (number, type, floor, area, occupants, rent, service_charge, owner_id, occupant_id) VALUES (?,?,?,?,?,?,?,?,?)',
      [number, type, floor, area, occ, rent, sc, owner, occupant]);
  const f2b = await prem('2B', 'flat', 2, 1100, 3, 18000, 3000, farhana, null);
  const f3a = await prem('3A', 'flat', 3, 1250, 4, 20000, 3500, farhana, tanvir);
  const f5c = await prem('5C', 'flat', 5, 1050, 2, 17000, 3000, karim, nusrat);
  const f7b = await prem('7B', 'flat', 7, 1250, 5, 22000, 3500, karim, salma);
  const g1 = await prem('G-1', 'shop', 0, 400, 0, 25000, 4000, jamal, jamal);
  const g2 = await prem('G-2', 'shop', 0, 350, 0, 21000, 3500, jamal, rafiq);

  const meter = (pid, no, util, type, provider, low, rem) =>
    ins('INSERT INTO meters (premises_id, meter_number, utility, payment_type, provider, low_level, remaining_units, consumption, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [pid, no, util, type, provider, low, rem, rem === null ? null : 0, rem !== null && rem <= low ? 'Low balance' : 'Active', s.nowStr()]);
  await meter(f7b, 'DPDC-7B-55012', 'electricity', 'prepaid', 'DPDC', 25, 41);
  await meter(f7b, 'TITAS-7B-2231', 'gas', 'postpaid', 'Titas Gas', 0, null);
  await meter(f3a, 'DESCO-3A-77410', 'electricity', 'prepaid', 'DESCO', 30, 140);
  await meter(f5c, 'DPDC-5C-55019', 'electricity', 'prepaid', 'DPDC', 20, 18);
  await meter(g1, 'DPDC-G1-60001', 'electricity', 'prepaid', 'DPDC', 40, 95);
  await meter(g2, 'DPDC-G2-60002', 'electricity', 'postpaid', 'DPDC', 0, null);

  const cur = s.monthOf();
  const prev = s.addMonths(cur, -1);
  const [py, pm] = prev.split('-').map(Number);

  // last month: shared charges, bills, mostly paid
  await s.saveShared(prev, 12000, 6000, 'occupant');
  await s.generateMonthlyBills(prev);
  await s.importPostpaidBills(prev);
  const prevBills = await db.q('SELECT b.*, p.occupant_id FROM bills b JOIN premises p ON p.id = b.premises_id WHERE b.month = ?', [prev]);
  const methods = ['bkash', 'nagad', 'bkash', 'bank'];
  let k = 0;
  for (const b of prevBills) {
    if (b.premises_id === f3a && b.type === 'service') continue;       // left unpaid -> overdue demo
    const payer = { id: b.occupant_id || farhana, role: 'tenant' };
    await s.payBill(payer, b.id, methods[k++ % methods.length], false, new Date(py, pm - 1, 5 + (k % 4), 11, 30));
  }
  for (const [cat, amt] of [['Guard salaries', 24000], ['Lift maintenance', 6000], ['Cleaning', 8000], ['Electric (common area)', 7500]]) {
    await db.q('INSERT INTO expenses (month, category, amount) VALUES (?,?,?)', [prev, cat, amt]);
  }

  // this month: bills generated, not paid yet
  await s.generateMonthlyBills(cur);
  await s.importPostpaidBills(cur);
  for (const [cat, amt] of [['Guard salaries', 24000], ['Cleaning', 8000]]) {
    await db.q('INSERT INTO expenses (month, category, amount) VALUES (?,?,?)', [cur, cat, amt]);
  }
  // Tanvir (3A) did not pay last month's service charge -> overdue with a late fee
  const overdue = await db.one("SELECT * FROM bills WHERE premises_id = ? AND month = ? AND type = 'service'", [f3a, prev]);
  const fee = Math.round(overdue.amount * require('../config').lateFeePercent / 100);
  await db.q('UPDATE bills SET late_fee = ? WHERE id = ?', [fee, overdue.id]);
  await s.notify(tanvir, 'Overdue', `Flat 3A Service charge (${s.monthName(prev)}) is overdue. Late fee ৳${fee} added. Total due ৳${(overdue.amount + fee).toLocaleString('en-US')}.`);
  await s.notify(nusrat, 'Low balance', 'Low prepaid balance: 5C meter DPDC-5C-55019 has 18 units left (alert level 20). Please recharge.');
};
