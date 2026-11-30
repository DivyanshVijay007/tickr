// Shows the nginx load balancer at work (run while `docker compose up` is running):
//   npm run lb:demo                 (10 requests to http://localhost:8080)
//   LB_URL=http://host:port LB_COUNT=20 npm run lb:demo
// Each line shows WHICH gateway copy and WHICH core-service copy answered.
const BASE = (process.env.LB_URL || 'http://localhost:8080').replace(/\/$/, '');
const COUNT = Number(process.env.LB_COUNT || 10);
const DEMO = { email: 'demo@tickr.app', password: 'Demo@1234' }; // created by `npm run seed:docker`

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(DEMO),
});
if (!login.ok) {
  console.error(`Login failed (${login.status}). Run "npm run seed:docker" first.`);
  process.exit(1);
}
const { token } = await login.json();

const counts = {};
const bump = (k) => (counts[k] = (counts[k] || 0) + 1);
console.log(`Sending ${COUNT} requests to ${BASE}/api/clients through nginx...\n`);

for (let i = 1; i <= COUNT; i++) {
  try {
    const res = await fetch(`${BASE}/api/clients`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    const gateway = res.headers.get('x-gateway') || '?';
    const core = res.headers.get('x-served-by') || '?';
    bump(gateway);
    bump(core);
    console.log(`#${String(i).padStart(2)}  HTTP ${res.status}   ${gateway.padEnd(10)} -> ${core}`);
  } catch (err) {
    console.log(`#${String(i).padStart(2)}  failed: ${err.message}`);
  }
}

console.log('\nRequests per copy:');
for (const [name, n] of Object.entries(counts).sort()) console.log(`  ${name.padEnd(10)} ${'#'.repeat(n)} ${n}`);
console.log('\nTry: docker compose stop core-1   then run this again - everything goes to core-2.');
