Server for Location Remainder

Setup

1. Copy `.env.example` to `.env` and fill in SMTP / Twilio credentials.
2. Install dependencies and start:

```bash
cd server
npm install
npm start
```

The server listens on port 4000 by default and exposes:
- `POST /notify/email` { destination, lat, lon, distance }
- `POST /notify/sms` { destination, lat, lon, distance }

These are called by the frontend demo at `http://localhost:3000`.
