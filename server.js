require('dotenv').config()
const express = require('express')
const bodyParser = require('body-parser')
const cors = require('cors')
const nodemailer = require('nodemailer')

const app = express()
app.use(cors())
app.use(bodyParser.json())

const PORT = process.env.PORT || 4000

// Nodemailer transporter
let transporter = null
if (process.env.SMTP_HOST && process.env.SMTP_USER) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  })
}

app.post('/notify/email', async (req, res) => {
  const { destination, lat, lon, distance, message } = req.body || {}
  if (!transporter) return res.status(500).json({ error: 'SMTP not configured' })
  if (!destination) return res.status(400).json({ error: 'destination required' })

  const from = process.env.FROM_EMAIL || process.env.SMTP_USER
  const subject = `Geo-Reminder: you're near the target (${Math.round(distance)} m)`
  const text = `${message ? `Reminder: ${message}\n\n` : ''}You are ${Math.round(distance)} meters away from the target location. Current coords: ${lat}, ${lon}`

  try {
    await transporter.sendMail({ from, to: destination, subject, text })
    res.json({ ok: true })
  } catch (e) {
    console.error('sendMail error', e)
    res.status(500).json({ error: 'failed to send email' })
  }
})

app.post('/notify/sms', async (req, res) => {
  const { destination, lat, lon, distance, message } = req.body || {}
  if (!destination) return res.status(400).json({ error: 'destination required' })

  const msg = `${message ? `Reminder: ${message}. ` : ''}You are ${Math.round(distance)} meters from the target. Coords: ${lat}, ${lon}`

  // Arkesel Integration
  if (process.env.ARKESEL_API_KEY) {
    const apiKey = process.env.ARKESEL_API_KEY
    const senderId = process.env.ARKESEL_SENDER_ID || 'Arkesel'
    const url = `https://sms.arkesel.com/sms/api?action=send-sms&api_key=${apiKey}&to=${destination}&from=${senderId}&sms=${encodeURIComponent(msg)}`

    try {
      const response = await fetch(url)
      const result = await response.json()
      // Arkesel success code is usually 1000 or status success
      if (result.status === 'success' || result.code === '1000' || result.code === 1000) {
        return res.json({ ok: true, provider: 'arkesel' })
      }
      console.error('Arkesel API error response:', result)
    } catch (e) {
      console.error('Arkesel fetch error', e)
    }
  }

  // Twilio Fallback
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const from = process.env.TWILIO_FROM

  if (sid && token && from) {
    try {
      const client = require('twilio')(sid, token)
      await client.messages.create({ body: msg, from, to: destination })
      return res.json({ ok: true, provider: 'twilio' })
    } catch (e) {
      console.error('twilio send error', e)
      return res.status(500).json({ error: 'failed to send sms via twilio' })
    }
  }

  res.status(500).json({ error: 'SMS provider not configured (Arkesel or Twilio)' })
})

app.get('/', (req, res) => res.json({ ok: true }))

app.listen(PORT, () => console.log(`Geo-Reminder server listening on ${PORT}`))
