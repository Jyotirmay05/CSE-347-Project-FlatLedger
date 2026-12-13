-- FlatLedger database tables (MySQL / MariaDB)
-- The server runs this file automatically on start. You can also view the
-- tables in phpMyAdmin (http://localhost/phpmyadmin) after the first start.

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  mobile VARCHAR(20) NOT NULL,
  password VARCHAR(100) NOT NULL,
  role ENUM('tenant','flat_owner','shop_owner','manager') NOT NULL
);

-- Flats and shops of the building ("premises")
CREATE TABLE IF NOT EXISTS premises (
  id INT AUTO_INCREMENT PRIMARY KEY,
  number VARCHAR(20) NOT NULL UNIQUE,
  type ENUM('flat','shop') NOT NULL,
  floor INT NOT NULL,
  area DOUBLE NOT NULL,
  occupants INT NOT NULL DEFAULT 0,
  rent DOUBLE NOT NULL DEFAULT 0,
  service_charge DOUBLE NOT NULL DEFAULT 0,
  owner_id INT NULL,
  occupant_id INT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id),
  FOREIGN KEY (occupant_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS meters (
  id INT AUTO_INCREMENT PRIMARY KEY,
  premises_id INT NOT NULL,
  meter_number VARCHAR(30) NOT NULL UNIQUE,
  utility ENUM('electricity','gas') NOT NULL,
  payment_type ENUM('prepaid','postpaid') NOT NULL,
  provider VARCHAR(50) NOT NULL,
  low_level DOUBLE NOT NULL DEFAULT 0,
  remaining_units DOUBLE NULL,
  consumption DOUBLE NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Active',
  updated_at DATETIME NULL,
  FOREIGN KEY (premises_id) REFERENCES premises(id)
);

-- Shared water bill and generator fuel for one month
CREATE TABLE IF NOT EXISTS shared_expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  month CHAR(7) NOT NULL UNIQUE,
  water DOUBLE NOT NULL,
  fuel DOUBLE NOT NULL,
  rule ENUM('equal','occupant','area') NOT NULL,
  created_at DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS bills (
  id INT AUTO_INCREMENT PRIMARY KEY,
  premises_id INT NOT NULL,
  month CHAR(7) NOT NULL,
  type ENUM('rent','service','shared','electricity','gas') NOT NULL,
  amount DOUBLE NOT NULL,
  late_fee DOUBLE NOT NULL DEFAULT 0,
  due_date DATE NOT NULL,
  status ENUM('unpaid','paid') NOT NULL DEFAULT 'unpaid',
  note VARCHAR(200) NULL,
  FOREIGN KEY (premises_id) REFERENCES premises(id)
);

CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  bill_id INT NOT NULL,
  user_id INT NOT NULL,
  amount DOUBLE NOT NULL,
  method ENUM('bkash','nagad','bank','cash') NOT NULL,
  transaction_id VARCHAR(40) NOT NULL,
  status ENUM('verified','failed') NOT NULL,
  paid_at DATETIME NOT NULL,
  FOREIGN KEY (bill_id) REFERENCES bills(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS receipts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  payment_id INT NOT NULL UNIQUE,
  receipt_no VARCHAR(30) NOT NULL,
  issued_at DATETIME NOT NULL,
  FOREIGN KEY (payment_id) REFERENCES payments(id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  channel VARCHAR(30) NOT NULL,
  type VARCHAR(30) NOT NULL,
  message VARCHAR(300) NOT NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  month CHAR(7) NOT NULL,
  category VARCHAR(50) NOT NULL,
  amount DOUBLE NOT NULL,
  note VARCHAR(200) NULL
);
