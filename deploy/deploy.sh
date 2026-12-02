#!/usr/bin/env bash
# Update an existing installation: pull code, install deps, migrate, rebuild frontend, refresh caches.
# Usage (on the server):  cd /var/www/hospital-ms && bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Backing up database"
(cd backend && php artisan hms:backup || echo "backup skipped")

echo "==> Pulling code"
git pull --ff-only

echo "==> Backend"
cd backend
composer install --no-dev --optimize-autoloader --no-interaction
php artisan down --retry=30 || true
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan up
cd ..

echo "==> Frontend"
cd frontend
npm ci
npm run build
cd ..

echo "==> Permissions"
sudo chown -R www-data:www-data backend/storage backend/bootstrap/cache
sudo systemctl reload php8.4-fpm || true

echo "Done."
