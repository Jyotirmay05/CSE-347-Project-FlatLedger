// FlatLedger settings - change these if your MySQL is set up differently.
// XAMPP default: user "root" with an EMPTY password.
module.exports = {
  port: 3000,                 // open http://localhost:3000
  mysql: {
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '',             // XAMPP default is empty
    database: 'flatledger'    // created automatically on first start
  },
  lateFeePercent: 5,          // late fee added to overdue bills (%)
  dueDay: 10,                 // bills are due on this day of the month
  reminderDaysBefore: 3       // send reminders this many days before the due date
};
