# Executive Scheduler

Full-stack executive appointment scheduler with Day/Week/Month/Table views, real-time conflict detection, printable A4 agendas, and LAN/QR mobile access — powered by Node.js, Express 5, and built-in SQLite.

![Node.js](https://img.shields.io/badge/Node.js-22.13%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue)

## Screenshots

### Day Timeline (Light Mode)
![Day Timeline View](docs/screenshots/day-view.png)

### Week Grid (Dark Mode)
![Week Grid Dark Mode](docs/screenshots/week-view-dark.png)

### Full Table & Quick Contact View
![Table View](docs/screenshots/table-view.png)

## Features

- **Four Interactive Calendar Views**:
  - **Day Timeline**: Hourly schedule (`08:00–20:00`, auto-expanding for early/late bookings) with a live current-time indicator and one-click slot booking.
  - **Week Grid**: 7-day board (Saturday–Friday) with daily appointment counters and quick-add buttons.
  - **Month Calendar**: Full monthly overview with appointment chips; click any day to jump to its timeline.
  - **Table View**: Searchable, filterable record table with one-click WhatsApp, phone call, and email actions.
- **Zero-Compile Embedded SQLite**: Uses Node.js 22's built-in `node:sqlite` (`DatabaseSync`) with WAL mode—no native C++ build tools required.
- **Real-Time Conflict Detection**: Automatically checks for overlapping time intervals (`start < existingEnd && end > existingStart`) while filling out or editing an appointment.
- **Executive Print Sheet**: Dedicated `@media print` A4 landscape layout for the selected day's active agenda, complete with signature blocks.
- **LAN & Mobile QR Code Access**: Automatically detects the host's primary LAN IPv4 address (filtering virtual/VPN adapters) and generates a scannable QR code so phones and tablets on the same Wi-Fi can connect instantly.
- **Excel-Ready CSV Export**: Exports filtered appointments as UTF-8 CSV with BOM so Arabic text opens cleanly in Microsoft Excel.
- **Dark & Light Themes**: Persisted theme preference with zero-flash initialization and `?theme=dark|light` URL support.
- **Configurable Office Branding**: Set `OFFICE_NAME` in `.env` to customize the header subtitle and printed agenda title.

## Tech Stack

- **Backend**: Node.js 22.13+, Express 5, `node:sqlite` (built-in SQLite), `qrcode`
- **Frontend**: Vanilla JavaScript (ES6+), HTML5, Tailwind CSS, Font Awesome, Cairo font (Arabic RTL UI)

## Getting Started

### Prerequisites

- **Node.js 22.13 or later** (required for built-in `node:sqlite` and `process.loadEnvFile`)

### Install & Run

```bash
git clone https://github.com/Hussam3471/executive-scheduler.git
cd executive-scheduler
npm install
```

Optional — populate the database with fictional demo appointments around the current week:

```bash
npm run seed
```

Start the server:

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser, or click **من الموبايل (Mobile)** in the header to scan the LAN QR code from a phone on the same Wi-Fi network.

> **Development mode** (auto-restarts on file changes): `npm run dev`
>
> **Windows shortcut**: Double-click `start.bat` to install dependencies (if needed), launch the server, and open the browser automatically.

## Configuration

Copy `.env.example` to `.env` and adjust as needed (all values are optional):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server port |
| `HOST` | `0.0.0.0` | Network interface to bind (`0.0.0.0` for LAN access, `127.0.0.1` for local only) |
| `OFFICE_NAME` | `مكتب المدير التنفيذي` | Office title displayed in the header and printable agenda |
| `DATA_DIR` | `./data` | Directory where `schedule.db` is stored |

No authentication is enabled by default since this app is designed for trusted office LAN / local executive-assistant workflows.

## API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/appointments` | List appointments (`date`, `from`/`to`, `month`/`year`, `status`, `priority`, `search`) |
| `GET` | `/api/appointments/:id` | Fetch a single appointment |
| `POST` | `/api/appointments` | Create an appointment (returns conflict metadata if overlapping) |
| `PUT` | `/api/appointments/:id` | Update an appointment |
| `PATCH` | `/api/appointments/:id/status` | Quick status update (`confirmed`, `pending`, `completed`, `cancelled`) |
| `DELETE` | `/api/appointments/:id` | Delete an appointment |
| `GET` | `/api/check-conflict` | Live overlap check for date/start time/duration |
| `GET` | `/api/stats` | Daily and overall appointment summary counts |
| `GET` | `/api/export/csv` | Download filtered appointments as UTF-8 BOM CSV |
| `GET` | `/api/network-info` | Detected LAN URLs and QR code data URL |
| `GET` | `/api/config` | Public UI configuration (`officeName`) |

## Project Structure

```text
executive-scheduler/
├── .github/workflows/ci.yml   # Node 22 syntax & smoke-test CI
├── docs/screenshots/          # App screenshots
├── public/
│   ├── index.html             # Single-page RTL UI & modals
│   ├── app.js                 # Calendar views, conflict check & API client
│   ├── styles.css             # Custom timeline, scrollbar & A4 print styles
│   └── favicon.svg            # Vector app icon
├── scripts/
│   └── seed.js                # Fictional demo data seeder
├── db.js                      # SQLite schema, validation & query helpers
├── server.js                  # Express 5 REST API, LAN IP & CSV export
├── .env.example               # Environment variable template
├── start.bat                  # Optional Windows launcher
└── package.json
```

## Roadmap

- Bilingual Arabic / English UI switcher
- Recurring appointments (daily / weekly / monthly series)
- Optional PIN / session protection for shared LAN deployments
- `.ics` (iCalendar) export for individual appointments

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.

## Author

**Hussam Orabi** — [GitHub](https://github.com/Hussam3471) · [LinkedIn](https://www.linkedin.com/in/hussam-orabi-947a31197/)
