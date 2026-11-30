#!/bin/bash
# Panel-side IP trust is in app/src/http.php (10.88.0.0/24 + X-CFMD-Client).
# This script only reloads Apache after you uploaded http.php / captcha.php.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root only"; exit 1; }
php -l /var/www/html/app/src/http.php
php -l /var/www/html/app/src/captcha.php
systemctl reload apache2
echo "ok. panel trusts WG 10.88.0.0/24 and reads X-CFMD-Client / CF-Connecting-IP / XFF"
