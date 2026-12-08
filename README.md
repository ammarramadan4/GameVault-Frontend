# GameVault

GameVault is a web app for tracking video game deals and saving games to a personal watchlist with target prices. When a saved game drops to or below your target price, the backend automatically sends you an email alert with the game cover image, current price, and target price.

## Virtual Machine Setup (VLAN `192.168.235.0/24`)

The project runs across 4 Ubuntu Server VMs on a private VLAN:

* **`gv-FE` (`192.168.235.130`)** – Front-End VM running Nginx to serve the HTML/CSS/JS pages (`login.html`, `index.html`) and forward `/api` requests to `gv-BE`.
* **`gv-BE` (`192.168.235.132`)** – Back-End VM running Node.js and Express (`server.js` via `systemd`) on port `3000`.
* **`gv-DB` (`192.168.235.129`)** – Database VM running MySQL with the `users` and `watchlist` tables.
* **`gv-Log` (`192.168.235.131`)** – Logging/Monitoring VM used to check Ubuntu system logs and GameVault's custom logs.

## UFW Firewall Rules

* **`gv-FE` (`.130`):** Allows `22/tcp` (SSH) and `80/tcp` (HTTP).
* **`gv-BE` (`.132`):** Allows `22/tcp` and `3000/tcp` only from `192.168.235.130` (`gv-FE`).
* **`gv-DB` (`.129`):** Allows `22/tcp` and `3306/tcp` only from `192.168.235.132` (`gv-BE`).
* **`gv-Log` (`.131`):** Allows `22/tcp` and syslog (`514/udp`) from `192.168.235.0/24`.

## Main Features

* **Account Registration & Login:** Validates username/password format with regex and hashes passwords using Node's built-in `crypto.pbkdf2Sync` with a per-user random salt. Raw passwords are never stored in MySQL or written to logs.
* **2FA & Password Reset:** Uses Nodemailer (SMTP) to send a 6-digit verification code on login and a 6-digit reset code when resetting a forgotten password.
* **Game Search:** Queries the public CheapShark API (`/api/games/search`) to pull live game prices, discounts, and cover images.
* **Watchlist & Price-Drop Email Alerts:** Users save games and set a target price in MySQL. Whenever `currentPrice <= targetPrice` (checked when adding a game, loading the watchlist, or every 15 minutes), the server emails an alert with the game image, current price, and target price.
* **System & Custom Logs:** Custom events (`[INFO]`, `[SECURITY]`, `[ERROR]`) are written to `/var/log/gamevault/app.log` alongside Ubuntu's system logs (`/var/log/syslog`, `/var/log/auth.log`).

## Tools Used
Ubuntu Server, Nginx, Node.js, ExpressJS, MySQL, HTML/CSS/JavaScript, UFW, Git, GitHub, Trello.
