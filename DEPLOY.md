# Deploying Hospital MS (production)

Target: Ubuntu 22.04 / 24.04 VPS, Nginx, PHP 8.4-FPM, MySQL 8, Node 20+.
The React app is built to static files and served by Nginx; `/api` requests go to Laravel.

## 1. Server packages

```bash
sudo apt update
sudo apt install -y nginx mysql-server git unzip curl
sudo add-apt-repository ppa:ondrej/php -y && sudo apt update
sudo apt install -y php8.4-fpm php8.4-cli php8.4-mysql php8.4-mbstring php8.4-xml php8.4-curl php8.4-zip php8.4-gd php8.4-bcmath php8.4-intl
curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs
```

## 2. Database

```bash
sudo mysql
CREATE DATABASE hospital_ms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'hms_user'@'localhost' IDENTIFIED BY 'a-strong-password';
GRANT ALL PRIVILEGES ON hospital_ms.* TO 'hms_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

## 3. Code

```bash
sudo mkdir -p /var/www && cd /var/www
sudo git clone <your-repo-url> hospital-ms     # or upload the folder (without vendor/ and node_modules/)
sudo chown -R $USER:www-data hospital-ms
cd hospital-ms/backend
cp .env.production.example .env               # then edit: APP_URL, DB_* password
composer install --no-dev --optimize-autoloader
php artisan key:generate
php artisan migrate --force
php artisan hms:install                       # asks super admin email + password (no demo data)
php artisan config:cache && php artisan route:cache && php artisan view:cache
sudo chown -R www-data:www-data storage bootstrap/cache

cd ../frontend
npm ci && npm run build                       # creates frontend/dist
```

> Do **not** run `db:seed` in production: the seeder creates the demo hospital and demo passwords.

## 4. Nginx + HTTPS

```bash
sudo cp /var/www/hospital-ms/deploy/nginx.conf /etc/nginx/sites-available/hms
sudo nano /etc/nginx/sites-available/hms      # set server_name and PHP socket version
sudo ln -s /etc/nginx/sites-available/hms /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d hms.example.com
```

## 5. Scheduler (daily backup at 02:00)

```bash
sudo crontab -u www-data -e
* * * * * cd /var/www/hospital-ms/backend && php artisan schedule:run >> /dev/null 2>&1
```

Backups are written to `backend/storage/app/backups` (last 14 kept). `hms:backup` uses `mysqldump`,
installed with `mysql-server`/`mysql-client`. Copy backups off the server regularly (e.g. rclone to Google Drive).

Restore: `gunzip < hms-YYYY-MM-DD_HHMMSS.sql.gz | mysql -u hms_user -p hospital_ms`

## 6. Updating

```bash
cd /var/www/hospital-ms && bash deploy/deploy.sh
```

Backs up, pulls, installs, migrates, rebuilds the frontend and refreshes caches.

## 7. First steps after install

1. Log in with the super admin → **Hospitals → Add hospital**: modules, doctor / patient / employee / user limits,
   subscription date, hospital admin login.
2. Hospital admin logs in → adds doctors, users (reception, lab, pharmacist, accountant, HR), loads the lab test
   catalog, HR setup and expense categories, adds medicines / suppliers and an opening purchase.

## Offline / LAN install (hospital's own computer, no internet)

A ready Windows package: PHP 8.4 + nginx + the app, installed to `C:\HMS`, started with Windows,
SQLite database in `C:\HMS\data`. What the hospital may use comes from a **license key**.

### Provider side (once)

1. On the platform (cloud) server: `php artisan hms:license-keys`
   - `storage/app/private/license/private.pem` = signing key. **Secret — back it up** (without it no new
     license can be made; anyone with it can make licenses). It is git-ignored and never put in the package.
   - `resources/license/public.pem` = checking key. Commit it; every package carries it.
   - The keys in this repo were made on the developer PC on 2026-12-02. Copy that `private.pem` to the
     platform server (same path) or run the command there and rebuild the package.
2. Build the package on a Windows PC with PHP 8.4 NTS x64, Node, Composer:
   `powershell -ExecutionPolicy Bypass -File deploy\offline\build.ps1 -Version 1.1.0`
   → `dist-offline\HMS-Setup-1.1.0.exe` (≈ 32 MB Windows installer) and `dist-offline\HMS-Offline-<date>.zip`
   (same package as a zip; ≈ 135 MB unzipped). nginx is downloaded once into `deploy\offline\cache`.
   The exe needs Inno Setup 6 on the build PC (`winget install JRSoftware.InnoSetup`); script:
   `deploy\offline\installer\hms.iss`. Without Inno Setup only the zip is made.

### At the hospital

1. Run **HMS-Setup-x.y.z.exe** (asks for admin; folder `C:\HMS` by default, no spaces) — or unzip and run
   **Install HMS.bat**. Both run the same `install.ps1`: port 80, or 8080 if 80 is busy; registers the
   "HMS Server" start-up task (SYSTEM), opens the firewall port, desktop + Start-menu icons, then opens the app
   (first time → `/activate`). The setup's last page shows the address for other computers.
   - Running a newer Setup over an existing install = upgrade: data, license, `.env` and storage are kept and the
     database is backed up first.
   - Uninstall from Windows Settings → Apps: stops the server, removes task, firewall rule and icons; asks before
     deleting `data\` (default: keep). The Install ID stays the same if HMS is installed again.
   - Silent install for IT staff: `HMS-Setup-1.1.0.exe /VERYSILENT /DIR=C:\HMS`.
   - The exe is not code-signed, so Windows SmartScreen may say "Windows protected your PC" → More info → Run anyway.
2. The page shows the **Install ID**. On the platform: Hospitals → **Offline license** → valid till + Install ID →
   download the `.key` file and send it. The key carries the hospital's current modules and limits.
3. Paste / load the key, create the admin login → Activate (standard lab tests, HR, expense and asset lists are added).
4. Other PCs open `http://<server-ip>` (installer prints it). Give the server a fixed IP in the router.

### License rules

- Signed with RSA-SHA256; the install can check a key but not make one. Editing the database does not help:
  modules, limits and expiry are copied back from the key on every request.
- Install ID locks the key to one PC (recommended). Without it the key works on any computer.
- After expiry: 7 grace days with a warning, then login stops. Renewal: Administration → License, or the
  "Enter license key" link on the login page (works without login), or `php artisan hms:license <file>`.
  A renewal key must be for the same hospital code and not expire earlier than the installed one.
- Moving the PC date back more than 2 days locks the system ("wrong PC date") until the date is fixed.
- The platform panel and super admin login are off in offline mode.

### Running

- `C:\HMS\HMS-Server.ps1` (watchdog) keeps nginx + 4 PHP FastCGI workers alive and runs the scheduler every
  minute. Logs: `C:\HMS\data\logs`.
- Backups: every hour it backs up if the last backup is older than 12 hours (keeps 30) in `C:\HMS\data\backups`;
  `BACKUP_COPY_TO='D:\HMS-Backup'` in `C:\HMS\app\.env` adds a second copy. **Backup now.bat**, **Restore backup.bat**.
- **Stop HMS.bat** / **Start HMS.bat**, **Uninstall HMS.bat** (keeps `data\`).
- Upgrade: run the new package's Install HMS.bat. `data\`, `app\.env` and `app\storage` are kept; the database
  is copied to `data\backups\hms-before-upgrade-*.sqlite`, then migrated.
- Tested: fresh install, activation, login, renewal, wrong-hospital / wrong-PC keys, upgrade, backup, stop/start
  (in a folder without the start-up task). The start-up task, firewall rule and desktop icon need admin rights
  and should be checked on the first real install.
- Not available offline: the QR lab report outside the hospital WiFi, SMS / WhatsApp, platform billing.

## Security checklist

- `APP_DEBUG=false`, `APP_ENV=production`, strong DB password, HTTPS on.
- Change every password created during setup; never use the demo seeder on a live server.
- Login is rate-limited (10 attempts / minute per IP) and an account locks for 15 minutes after 5 wrong
  passwords. Set `SANCTUM_EXPIRATION` to force periodic re-login.
- Security headers (CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS on HTTPS)
  are added by Laravel to API answers and by `deploy/nginx.conf` to the React files. API answers are
  `Cache-Control: no-store`. Other websites cannot call the API unless listed in `CORS_ALLOWED_ORIGINS`.
- Public website (`/`): company details come from Platform → Settings (bank / tax details are never public).
  The demo form has a hidden honeypot, a minimum fill time, 3 requests/minute and 5/day per IP, and
  de-duplicates the same phone within 10 minutes. Requests appear under Platform → **Leads**.
- Suspending a hospital from the platform panel logs out all its users immediately.
