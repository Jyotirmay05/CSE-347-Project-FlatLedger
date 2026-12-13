// FlatLedger demo server: run "npm start", then open http://localhost:3000
const express = require('express');
const path = require('path');
const config = require('./config');
const db = require('./db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
// Bootstrap + icons are served from node_modules, so the site works without internet
app.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules', 'bootstrap', 'dist')));
app.use('/vendor/bootstrap-icons', express.static(path.join(__dirname, 'node_modules', 'bootstrap-icons', 'font')));
app.use('/api', require('./routes/api'));

(async () => {
  try {
    await db.init();
  } catch (e) {
    if (!/ECONNREFUSED|ER_ACCESS_DENIED|ENOTFOUND|ETIMEDOUT/.test(e.code || '')) {
      console.error('\n  Database setup failed:', e.message, '\n'); process.exit(1);
    }
    console.error('\n  Could not connect to MySQL.');
    console.error('  1) Open the XAMPP Control Panel and click "Start" next to MySQL.');
    console.error('  2) Check the user/password in config.js (XAMPP default: root with an empty password).');
    console.error('\n  Details:', e.code || '', e.message, '\n');
    process.exit(1);
  }
  app.listen(config.port, () => {
    console.log('\n  FlatLedger is running!');
    console.log(`  Open http://localhost:${config.port} in your browser.`);
    console.log('  Press Ctrl + C here to stop the server.\n');
  });
})();
