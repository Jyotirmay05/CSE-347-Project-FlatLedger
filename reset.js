// "npm run reset-db" -> deletes the flatledger database so fresh sample data loads on the next start.
const mysql = require('mysql2/promise');
const config = require('../config');

(async () => {
  const { host, port, user, password, database } = config.mysql;
  try {
    const conn = await mysql.createConnection({ host, port, user, password });
    await conn.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await conn.end();
    console.log(`Database "${database}" deleted. Run "npm start" to recreate it with fresh sample data.`);
  } catch (e) {
    console.error('Could not reset the database. Is MySQL running in XAMPP?\n', e.message);
    process.exit(1);
  }
})();
