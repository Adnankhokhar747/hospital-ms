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

## Windows / local network (single PC as server)

For a hospital running on its own LAN without a VPS: install Laragon (or XAMPP) with PHP 8.4 + MySQL, put the
project in `C:\laragon\www\hospital-ms`, enable `extension=pdo_mysql` in php.ini, follow steps 3 (with
`DB_CONNECTION=mysql`), then point an Nginx/Apache vhost like `deploy/nginx.conf` at `frontend/dist` and
`backend/public`. Other PCs open `http://<server-ip>/`. Schedule `php artisan schedule:run` every minute with
Windows Task Scheduler for backups.

## Security checklist

- `APP_DEBUG=false`, `APP_ENV=production`, strong DB password, HTTPS on.
- Change every password created during setup; never use the demo seeder on a live server.
- Login is rate-limited (10 attempts / minute). Set `SANCTUM_EXPIRATION` to force periodic re-login.
- Suspending a hospital from the platform panel logs out all its users immediately.
