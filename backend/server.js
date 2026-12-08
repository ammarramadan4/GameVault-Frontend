const express = require('express');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const fs = require('fs');
const nodemailer = require('nodemailer');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const LOG_FILE = '/var/log/gamevault/app.log';
const SIX_WEEKS_SEC = 42 * 24 * 60 * 60;
const USER_AGENT = 'GameVault-IT340-NJIT/1.0 (ammar.ramadan.589@gmail.com)';
const pending2FA = new Map();

function writeLog(level, event, detail) {
  const line = `[${new Date().toISOString()}] [${level}] [${event}] ${detail}\n`;
  console.log(line.trim());
  try { fs.appendFileSync(LOG_FILE, line); } catch (e) {}
}

const pool = mysql.createPool({
  host: DB_HOST,
  user: 'gv_user',
  password: 'GameVault2026!',
  database: 'gamevault',
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10
});

const mailer = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
}

function getBestImage(deal) {
  if (deal.steamAppID) {
    return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${deal.steamAppID}/header.jpg`;
  }
  return deal.thumb || '';
}

function isDiscountedLast6Weeks(deal) {
  const sale = parseFloat(deal.salePrice);
  const normal = parseFloat(deal.normalPrice);
  const lastChange = Number(deal.lastChange || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  const activeSale = deal.isOnSale === '1' || (normal > 0 && sale < normal);
  const withinSixWeeks = lastChange > 0 && (nowSec - lastChange) <= SIX_WEEKS_SEC;
  return activeSale && withinSixWeeks;
}

async function runPriceAlertCheck(targetUserId = null) {
  let triggered = 0;
  try {
    const sql = targetUserId
      ? 'SELECT w.*, u.email, u.username FROM watchlist w JOIN users u ON w.user_id = u.id WHERE w.user_id = ?'
      : 'SELECT w.*, u.email, u.username FROM watchlist w JOIN users u ON w.user_id = u.id';
    const [items] = await pool.query(sql, targetUserId ? [targetUserId] : []);

    for (const item of items) {
      const r = await fetch(`https://www.cheapshark.com/api/1.0/games?id=${encodeURIComponent(item.game_id)}`, {
        headers: { 'User-Agent': USER_AGENT }
      });
      if (!r.ok) continue;
      const data = await r.json();
      const deals = data.deals || [];
      if (!deals.length) continue;

      const lowestPrice = Math.min(...deals.map(d => parseFloat(d.price)));
      await pool.query('UPDATE watchlist SET sale_price = ? WHERE id = ?', [lowestPrice, item.id]);

      if (item.target_price !== null && !item.alert_sent && lowestPrice <= parseFloat(item.target_price)) {
        const gameImg = item.thumb || (data.info && data.info.thumb) || "";
        const safeTitle = String(item.title || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const imgHtml = gameImg ? `<img src="${gameImg}" alt="${safeTitle}" style="width:100%;max-width:320px;border-radius:8px;margin:14px auto;display:block;border:1px solid #4c1d95;" />` : "";
        await mailer.sendMail({
          from: `"GameVault Price Alerts" <${process.env.SMTP_USER}>`,
          to: item.email,
          subject: `Price Drop Alert: ${item.title} is now ${lowestPrice.toFixed(2)}!`,
          text: `The game you waited is finally at your preferred price, log in and get it before it's too late!!\n\nGame: ${item.title}\nCurrent Price: ${lowestPrice.toFixed(2)}\nYour Target Price: ${parseFloat(item.target_price).toFixed(2)}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#13111c;color:#f3f4f6;border-radius:12px;overflow:hidden;border:1px solid #6d28d9;">
            <div style="background:linear-gradient(135deg,#6d28d9,#9333ea);padding:18px 24px;text-align:center;">
              <h1 style="margin:0;font-size:24px;letter-spacing:0.5px;color:#ffffff;">GameVault</h1>
            </div>
            <div style="padding:22px 24px;text-align:center;">
              <p style="font-size:16px;font-weight:bold;color:#c084fc;margin-top:0;">The game you waited is finally at your preferred price, log in and get it before it's too late!!</p>
              ${imgHtml}
              <h2 style="margin:12px 0 8px;font-size:19px;color:#ffffff;">${safeTitle}</h2>
              <p style="margin:6px 0;font-size:15px;">Current Price: <strong style="color:#4ade80;">${lowestPrice.toFixed(2)}</strong></p>
              <p style="margin:6px 0 18px;font-size:15px;">Your Target Price: <strong style="color:#c084fc;">${parseFloat(item.target_price).toFixed(2)}</strong></p>
              <a href="http://192.168.235.130/login.html" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:bold;padding:11px 22px;border-radius:8px;">Log In to GameVault</a>
            </div>
          </div>`
        });
        await pool.query('UPDATE watchlist SET alert_sent = 1 WHERE id = ?', [item.id]);
        writeLog('INFO', 'PRICE_ALERT_SENT', `user=${item.username} game="${item.title}" price=$${lowestPrice}`);
        triggered++;
      }
    }
  } catch (err) {
    writeLog('ERROR', 'PRICE_ALERT_ERR', err.message);
  }
  return triggered;
}

setInterval(() => runPriceAlertCheck(), 15 * 60 * 1000);

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: DB_HOST });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});


const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.#_-])[A-Za-z\d@$!%*?&.#_-]{8,64}$/;
const pendingReset = new Map();

app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) return res.status(400).json({ error: 'All fields required' });
  if (!USERNAME_REGEX.test(username)) return res.status(400).json({ error: 'Username must be 3-20 characters (letters, numbers, underscores only).' });
  if (!PASSWORD_REGEX.test(password)) return res.status(400).json({ error: 'Password must be 8+ chars with uppercase, lowercase, number, and symbol (@$!%*?&.#_-).' });
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    await pool.query('INSERT INTO users (username, email, password_hash, salt) VALUES (?, ?, ?, ?)', [username, email, hash, salt]);
    writeLog('INFO', 'USER_REGISTER', `Registered user=${username}`);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: 'Username or email already exists' });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? OR email = ?', [username, username]);
    if (!rows.length || hashPassword(password, rows[0].salt) !== rows[0].password_hash) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = rows[0];
    const code = String(Math.floor(100000 + Math.random() * 900000));
    pending2FA.set(user.username, { code, userId: user.id, expires: Date.now() + 300000 });
    await mailer.sendMail({
      from: `"GameVault Security" <${process.env.SMTP_USER}>`,
      to: user.email,
      subject: 'Your GameVault 2FA Verification Code',
      text: `Your 6-digit GameVault login code is: ${code}\nThis code expires in 5 minutes.`
    });
    writeLog('SECURITY', '2FA_EMAIL_SENT', `user=${user.username}`);
    res.json({ success: true, requires2FA: true, username: user.username });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send 2FA email: ' + err.message });
  }
});

app.post('/api/verify-2fa', (req, res) => {
  const { username, code } = req.body;
  const entry = pending2FA.get(username);
  if (!entry || entry.code !== String(code).trim() || Date.now() > entry.expires) {
    return res.status(401).json({ error: 'Invalid or expired 2FA code' });
  }
  pending2FA.delete(username);
  const token = crypto.randomBytes(24).toString('hex');
  writeLog('INFO', 'LOGIN_SUCCESS', `2FA verified user=${username}`);
  res.json({ success: true, token, userId: entry.userId, username });
});


app.post('/api/forgot-password', async (req, res) => {
  const email = (req.body.email || '').trim();
  if (!email) return res.status(400).json({ error: 'Email is required' });
  try {
    const [rows] = await pool.query('SELECT id, username, email FROM users WHERE email = ?', [email]);
    if (rows.length) {
      const user = rows[0];
      const code = String(Math.floor(100000 + Math.random() * 900000));
      pendingReset.set(user.email.toLowerCase(), { code, userId: user.id, expires: Date.now() + 600000 });
      await mailer.sendMail({
        from: `"GameVault Security" <${process.env.SMTP_USER}>`,
        to: user.email,
        subject: 'GameVault Password Reset Code',
        text: `Your 6-digit GameVault password reset code is: ${code}\nThis code expires in 10 minutes.`
      });
      writeLog('SECURITY', 'RESET_EMAIL_SENT', `user=${user.username}`);
    }
    res.json({ success: true, message: 'If that email is registered, a 6-digit reset code has been sent.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send reset email: ' + err.message });
  }
});

app.post('/api/reset-password', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').trim();
  const newPassword = req.body.newPassword || '';

  if (!PASSWORD_REGEX.test(newPassword)) {
    return res.status(400).json({ error: 'New password must be 8+ chars with uppercase, lowercase, number, and symbol (@$!%*?&.#_-).' });
  }
  const entry = pendingReset.get(email);
  if (!entry || entry.code !== code || Date.now() > entry.expires) {
    return res.status(401).json({ error: 'Invalid or expired reset code' });
  }
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(newPassword, salt);
    await pool.query('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?', [hash, salt, entry.userId]);
    pendingReset.delete(email);
    writeLog('SECURITY', 'PASSWORD_RESET_SUCCESS', `userId=${entry.userId}`);
    res.json({ success: true, message: 'Password updated successfully! You can now sign in.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/games/search', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const q = (req.query.q || '').trim();
  const page = Math.max(0, parseInt(req.query.page || '0', 10) || 0);
  const pageSize = 20;

  try {
    const params = new URLSearchParams({ pageNumber: String(page), pageSize: String(pageSize) });
    if (q) params.set('title', q);

    const r = await fetch(`https://www.cheapshark.com/api/1.0/deals?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT }
    });
    if (!r.ok) return res.status(r.status).json({ error: `CheapShark API returned ${r.status}` });

    const totalPagesHeader = r.headers.get('x-total-page-count');
    const totalPages = totalPagesHeader ? parseInt(totalPagesHeader, 10) + 1 : 1;
    const raw = await r.json();

    const deals = raw.map(d => ({
      ...d,
      image: getBestImage(d),
      recentDiscount: isDiscountedLast6Weeks(d)
    }));

    writeLog('INFO', 'API_CATALOG', `query="${q}" page=${page} count=${deals.length}`);
    res.json({ deals, page, pageSize, totalPages, hasNext: deals.length === pageSize && (page + 1) < totalPages });
  } catch (err) {
    writeLog('ERROR', 'CHEAPSHARK_ERR', err.message);
    res.status(502).json({ error: 'Failed to reach CheapShark API' });
  }
});

app.get('/api/watchlist/:userId', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await runPriceAlertCheck(req.params.userId);
    const [rows] = await pool.query('SELECT * FROM watchlist WHERE user_id = ? ORDER BY added_at DESC', [req.params.userId]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/watchlist', async (req, res) => {
  const { userId, gameId, title, salePrice, normalPrice, thumb, targetPrice } = req.body;
  const parsedTarget = (targetPrice !== undefined && targetPrice !== '' && !isNaN(targetPrice)) ? parseFloat(targetPrice) : null;
  try {
    await pool.query(
      'INSERT INTO watchlist (user_id, game_id, title, sale_price, normal_price, thumb, target_price, alert_sent) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
      [userId || 1, gameId || '0', title, salePrice || 0, normalPrice || 0, thumb || '', parsedTarget]
    );
    const alertsSent = await runPriceAlertCheck(userId || 1);
    res.json({ success: true, alertsSent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/watchlist/check-alerts/:userId', async (req, res) => {
  const alertsSent = await runPriceAlertCheck(req.params.userId);
  res.json({ success: true, alertsSent });
});

app.delete('/api/watchlist/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM watchlist WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(3000, '0.0.0.0', () => {
  writeLog('INFO', 'SERVER_START', `GameVault API listening on port 3000 (DB=${DB_HOST})`);
});
