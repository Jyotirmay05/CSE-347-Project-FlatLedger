// Connects to MySQL, creates the database and tables, and loads sample data.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./config');

let pool;

async function init() {
  const { host, port, user, password, database } = config.mysql;
  // 1. create the database if it does not exist yet
  const conn = await mysql.createConnection({ host, port, user, password });
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
  await conn.end();

  // 2. connection pool used by the whole app
  pool = mysql.createPool({ host, port, user, password, database, dateStrings: true, connectionLimit: 10 });

  // 3. create tables
  const sql = fs.readFileSync(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
  const statements = sql.split(';').map(s => s.replace(/--.*$/gm, '').trim()).filter(Boolean);
  for (const st of statements) await pool.query(st);

  // 4. load sample data the first time
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM users');
  if (n === 0) {
    await require('./db/seed')(module.exports);
    console.log('  Sample data loaded.');
  }
}

// q(sql, params) -> rows (for SELECT) or result (for INSERT/UPDATE)
async function q(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function one(sql, params = []) {
  const rows = await q(sql, params);
  return rows[0] || null;
}

async function close() { if (pool) await pool.end(); }

module.exports = { init, q, one, close };
