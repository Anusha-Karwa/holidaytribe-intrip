// Creates apps/web/.env and apps/mobile/.env from the examples (never overwrites), with random secrets.
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const web = 'apps/web/.env';
if (existsSync(web)) console.log(`[setup:env] ${web} exists, leaving it alone`);
else {
  let s = readFileSync('apps/web/.env.example', 'utf8');
  s = s.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(32).toString('hex')}`);
  s = s.replace(/^CRON_SECRET=.*$/m, `CRON_SECRET=${randomBytes(24).toString('hex')}`);
  writeFileSync(web, s);
  console.log(`[setup:env] wrote ${web} (PGlite, all mocks, demo mode on)`);
}
const mobileExample = 'apps/mobile/.env.example';
const mobile = 'apps/mobile/.env';
if (existsSync(mobileExample) && !existsSync(mobile)) {
  const ip =
    Object.values(networkInterfaces())
      .flat()
      .find((i) => i && i.family === 'IPv4' && !i.internal)?.address ?? 'localhost';
  copyFileSync(mobileExample, mobile);
  writeFileSync(mobile, readFileSync(mobile, 'utf8').replace('<your-LAN-IP>', ip));
  console.log(`[setup:env] wrote ${mobile} (API at http://${ip}:3000)`);
}
