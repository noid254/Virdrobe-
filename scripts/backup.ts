/**
 * Consistent online backup of the database (safe while the server is running).
 *   npx tsx scripts/backup.ts            -> DATA_DIR/backups/virdrobe-YYYYMMDD-HHMM.sqlite, keeps the newest 14
 * Image files live in DATA_DIR/media and DATA_DIR/renders: copy those too (see DEPLOY.md, rsync).
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { db, dataDir } from '../server/db';

const dir = path.join(dataDir(), 'backups');
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const file = path.join(dir, `virdrobe-${stamp}.sqlite`);
if (fs.existsSync(file)) fs.rmSync(file);
db().exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
const keep = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite')).sort().reverse();
for (const old of keep.slice(14)) fs.rmSync(path.join(dir, old));
console.log(`Backup written: ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
