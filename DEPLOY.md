# Deploying Virdrobe on Contabo (Ubuntu 22.04/24.04)

Data lives on the server's own disk in `DATA_DIR` (`/var/lib/virdrobe`): the SQLite database, stored images and try-on renders.
**Back this folder up** (step 6). The server is stateless otherwise.

## 1. One-time server setup
```bash
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx ufw git curl
# Node 22 (>= 22.13 is required for the built-in SQLite)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo useradd --system --create-home --shell /usr/sbin/nologin virdrobe
sudo mkdir -p /var/lib/virdrobe && sudo chown virdrobe:virdrobe /var/lib/virdrobe && sudo chmod 700 /var/lib/virdrobe
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

## 2. App
```bash
sudo git clone https://github.com/noid254/Virdrobe-.git /opt/virdrobe && cd /opt/virdrobe
sudo git checkout main            # after merging the feature branches
sudo npm ci && sudo npm run build
sudo chown -R virdrobe:virdrobe /opt/virdrobe
sudo cp deploy/virdrobe.env.example /etc/virdrobe.env && sudo chmod 600 /etc/virdrobe.env
sudo nano /etc/virdrobe.env       # fill in SESSION_SECRET (openssl rand -hex 48), RUNPOD_*, APP_URL
sudo cp deploy/virdrobe.service /etc/systemd/system/ && sudo systemctl daemon-reload
sudo systemctl enable --now virdrobe && sudo systemctl status virdrobe
```

## 3. HTTPS
Point your domain's DNS A record at the server, then:
```bash
sudo cp deploy/nginx-virdrobe.conf /etc/nginx/sites-available/virdrobe   # edit YOUR-DOMAIN
sudo ln -s /etc/nginx/sites-available/virdrobe /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d YOUR-DOMAIN
```

## 4. Adding credits after a seller pays (no M-Pesa integration yet)
```bash
cd /opt/virdrobe
sudo -u virdrobe env $(cat /etc/virdrobe.env | xargs) npx tsx scripts/credit.ts <seller-handle>                       # show balance
sudo -u virdrobe env $(cat /etc/virdrobe.env | xargs) npx tsx scripts/credit.ts <seller-handle> 50 QK12AB34CD        # +50 credits (KES 500)
sudo -u virdrobe env $(cat /etc/virdrobe.env | xargs) npx tsx scripts/wardrobe.ts <handle> 50 QK98ZY76XW             # +50 wardrobe slots (KES 1,000)
```
The M-Pesa code can only be used once, so running a command twice never double-credits.
Prices: 1 credit = 1 try-on = KES 10. Packs: 50 = KES 500, 100 = KES 1,000, 250 = KES 2,500.

## 5. Updating
```bash
cd /opt/virdrobe && sudo git pull && sudo npm ci && sudo npm run build && sudo systemctl restart virdrobe
```

## 6. Backups (do this on day one)
Daily database snapshot + copy of the image folders to a second place (another server, or a Contabo Object Storage bucket):
```bash
# crontab -e   (as root)
15 3 * * * cd /opt/virdrobe && sudo -u virdrobe env $(cat /etc/virdrobe.env | xargs) npx tsx scripts/backup.ts
30 3 * * * rsync -a /var/lib/virdrobe/backups /var/lib/virdrobe/media user@OTHER-SERVER:/backups/virdrobe/
```
Restore: `sudo systemctl stop virdrobe`, copy a backup over `/var/lib/virdrobe/virdrobe.sqlite` (delete any `-wal`/`-shm` files next to it), start again.
**A backup that has never been restored is not a backup. Test a restore once.**

## 7. Upgrading from the old db.json
Put the old `db.json` into `DATA_DIR` before the first start. On first start it is imported (images moved to files, token balances carried over)
and renamed to `db.json.migrated`.
