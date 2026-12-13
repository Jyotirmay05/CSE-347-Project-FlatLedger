# FlatLedger – Demo Website (runs on localhost)

FlatLedger is a building billing and utility management dashboard (CSE 347 project).
This prototype runs on **your own laptop**. Nothing is put online.

> **Simulated parts:** DPDC/DESCO prepaid meter data, bKash/Nagad payments, and SMS/email
> messages are simulated, as described in the project proposal. Everything else
> (billing, splitting, receipts, reports) really works and is saved in MySQL.

---

## What is "localhost"?

`localhost` means **this computer**. When you start the project, your laptop becomes a small
web server, and you open the site in your browser at **http://localhost:3000**. Only your
computer can see it, which is perfect for a project demo.

The project has 3 parts:

| Part | Technology | Where |
|---|---|---|
| Frontend (pages) | HTML, CSS, Bootstrap 5, JavaScript | `public/` |
| Backend (logic + API) | Node.js + Express | `server.js`, `services.js`, `routes/` |
| Database | MySQL (XAMPP) | created automatically as `flatledger` |

---

## Part A – Install the tools (one time only)

1. **Node.js** – go to https://nodejs.org, download the **LTS** version and install it
   (keep clicking *Next*; leave all options as they are).
2. **XAMPP** – go to https://www.apachefriends.org, download XAMPP for Windows and install it.
   You only need the **MySQL** part (Apache is optional).
3. **VS Code** (optional, to view and edit the code) – https://code.visualstudio.com

To check Node.js: open **Command Prompt** and type:

```
node -v
npm -v
```

You should see version numbers (for example `v22.x.x` and `10.x.x`).
If you see *"not recognized"*, restart the computer and try again.

---

## Part B – Run the website

### Step 1 – Start MySQL
Open the **XAMPP Control Panel** and click **Start** next to **MySQL**.
It turns green and shows port `3306`.

### Step 2 – Open the project folder
Unzip `FlatLedger_Website.zip`, for example to `C:\FlatLedger`.

### Step 3 – Start FlatLedger

**Easy way (Windows):** double-click **`start-windows.bat`**.
The first time, it installs the packages automatically (needs internet once, about 1 minute),
then starts the server and opens the browser.

**Manual way (any computer):** open a terminal in the project folder
(in VS Code: *File → Open Folder*, then *Terminal → New Terminal*) and run:

```
npm install
npm start
```

`npm install` is only needed the first time. You will see:

```
  FlatLedger is running!
  Open http://localhost:3000 in your browser.
```

### Step 4 – Open the site
Go to **http://localhost:3000** in Chrome or Edge.

The first start creates the `flatledger` database and loads the sample data automatically.

**Keep the terminal window open** while you use the site. To stop the server, click the
terminal and press **Ctrl + C**.

---

## Demo accounts (password for all: `1234`)

Click any account on the login page to log in instantly.

| Name | Role | What to show |
|---|---|---|
| Rahim Uddin | Building Manager | Generate bills, record shared water & fuel, daily check, cash payments, reports |
| Salma Akter | Tenant, Flat 7B | Remaining prepaid units, pay with bKash, receipt with QR code |
| Tanvir Hasan | Tenant, Flat 3A | Overdue bill with late fee, failed payment demo |
| Nusrat Jahan | Tenant, Flat 5C | **Low prepaid balance** alert (18 units left) |
| Karim Chowdhury | Flat Owner (5C, 7B) | Rent status of his flats, reports |
| Farhana Islam | Flat Owner (2B, 3A) | Vacant flat 2B, her flats' bills |
| Jamal Hossain | Shop Owner (G-1, G-2) | Shop bills and prepaid meter |
| Rafiq Mia | Shop Tenant (G-2) | Shop rent and postpaid electricity |

---

## Suggested demo for the presentation (5 minutes)

1. **Login page** – show the four kinds of users.
2. **Salma (tenant)** → *Overview*: total due, remaining prepaid units, alerts.
   → *Meters*: click **Fetch from DPDC**, and the units go down (simulated provider data).
   → *Bills*: **Pay** the rent with **bKash**, see "Verifying…", then the **receipt** (print it).
   → *Notifications*: the SMS + email confirmation.
3. **Tanvir** → pay a bill with **"Simulate a failed verification"** ticked: the bill stays
   unpaid and a failure alert is sent.
4. **Rahim (manager)** → *Shared Charges*: enter water ৳12,000 + fuel ৳6,000, choose
   **Per occupant**, click **Preview split**, then **Save**. Each flat's share is added to its bill.
   → *Overview*: **Run daily check** (sends reminders, adds late fees, refreshes meters).
   → *Bills*: **Record cash** for a bill.
   → *Reports*: collection vs expenses for the month.

---

## Useful commands

| Command | What it does |
|---|---|
| `npm start` | Start the website |
| `npm run reset-db` | Delete all data; the next `npm start` loads fresh sample data |

You can see the database tables in **phpMyAdmin**: start **Apache** and **MySQL** in XAMPP,
then open http://localhost/phpmyadmin and choose the `flatledger` database.

---

## Problems and fixes

| Problem | Fix |
|---|---|
| `Could not connect to MySQL` | Start MySQL in the XAMPP Control Panel. |
| MySQL will not start in XAMPP (port 3306 busy) | Another MySQL is running. Stop it in Windows *Services*, or restart the PC. |
| `Access denied for user 'root'` | Your MySQL has a password. Put it in `config.js` → `password: '...'`. |
| `EADDRINUSE: port 3000` | FlatLedger is already running in another window, or change `port` in `config.js`. |
| `'npm' is not recognized` | Install Node.js, then restart the computer. |
| Page looks plain or has no icons | Run `npm install` again (it downloads Bootstrap into `node_modules`). |
| Want to start from fresh data | `npm run reset-db`, then `npm start`. |

---

## Project structure

```
flatledger/
├── server.js            starts Express and serves the pages
├── config.js            MySQL user/password, port, late-fee %, due day
├── db.js                connects to MySQL, creates database + tables
├── services.js          business logic (billing, split, meters, payments, alerts)
├── routes/api.js        all /api/... endpoints used by the pages
├── db/schema.sql        the 9 tables (users, premises, meters, bills, payments, ...)
├── db/seed.js           sample data (8 users, 4 flats, 2 shops, meters, bills)
├── db/reset.js          "npm run reset-db"
├── public/index.html    login page
├── public/app.html      dashboard
├── public/js/app.js     dashboard sections (overview, meters, bills, ...)
├── public/css/style.css design
└── start-windows.bat    one-click start on Windows
```

## How the main features work

- **Monthly billing** – the manager picks a month and clicks *Generate monthly bills*: every
  occupied flat/shop gets a rent and a service-charge bill (due on the 10th, set in `config.js`).
  A vacant flat only gets the service charge, billed to its owner.
- **Shared utility charges** – the water bill + generator fuel are split among flats by
  *equal share*, *per occupant* or *by flat area* and added to each flat's bill.
- **Prepaid meters** – *Fetch from DPDC/DESCO* simulates the provider's data: units go down;
  when they fall below the alert level, an SMS + email low-balance alert is created.
- **Payments** – bKash/Nagad/bank payments are "verified" (simulated); a verified payment
  marks the bill paid, stores the transaction ID and creates a receipt. Cash is recorded by
  the manager.
- **Daily check** – sends reminders 3 days before the due date, adds a 5% late fee to overdue
  bills, and refreshes all prepaid meters.
- **Notifications** – every alert is stored for SMS, Email and In-app (simulated sending).
