// Shows the nginx load balancer at work (run while `docker compose up` is running):
//   npm run lb:demo            (sends 10 requests to http://localhost:8080)
//   LB_URL=http://host:port npm run lb:demo
// Each line prints which gateway instance answered; with round-robin they alternate.
const BASE = (process.env.LB_URL || 'http://localhost:8080').replace(/\/$/, '');
const COUNT = Number(process.env.LB_COUNT || 10);

const counts = {};
console.log(`Sending ${COUNT} requests to ${BASE}/health through nginx...\n`);

for (let i = 1; i <= COUNT; i++) {
  try {
    const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(80000) });
    const servedBy = res.headers.get('x-served-by') || '?';
    const upstream = res.headers.get('x-upstream') || '?';
    counts[servedBy] = (counts[servedBy] || 0) + 1;
    console.log(`#${String(i).padStart(2)}  HTTP ${res.status}  served by ${servedBy.padEnd(10)} (nginx upstream ${upstream})`);
  } catch (err) {
    console.log(`#${String(i).padStart(2)}  failed: ${err.message}`);
  }
}

console.log('\nRequests per gateway instance:');
for (const [name, n] of Object.entries(counts)) console.log(`  ${name.padEnd(10)} ${'#'.repeat(n)} ${n}`);
