// Creates a demo account with realistic data THROUGH THE GATEWAY API,
// so it exercises the real flow (auth -> core -> invoice -> events).
//
//   npm run seed                       (local gateway on :4000)
//   SEED_API_URL=https://your-gateway.onrender.com npm run seed
const API = `${(process.env.SEED_API_URL || 'http://localhost:4000').replace(/\/$/, '')}/api`;
const DEMO = { name: 'Aarav Sharma', email: 'demo@tickr.app', password: 'Demo@1234' };

let token = null;

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${data?.error?.message || text}`);
  return data;
}

const daysAgo = (n, hour = 10, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d;
};

async function main() {
  console.log(`Seeding via ${API}`);

  // 1. Account (register, or log in if it already exists)
  try {
    ({ token } = await call('POST', '/auth/register', DEMO));
    console.log('✔ registered demo user');
  } catch {
    ({ token } = await call('POST', '/auth/login', { email: DEMO.email, password: DEMO.password }));
    console.log('✔ demo user exists - logged in');
    const existing = await call('GET', '/clients');
    if (existing.length) {
      console.log('Demo data already present - nothing to do.');
      return printLogin();
    }
  }

  await call('PUT', '/auth/me', {
    name: DEMO.name,
    business: { name: 'Aarav Sharma Design Studio', address: '42, MG Road\nBengaluru, Karnataka 560001', taxId: '29ABCDE1234F1Z5', phone: '+91 98765 43210' },
    currency: 'INR',
    defaultTaxRate: 18,
    invoicePrefix: 'INV',
  });
  console.log('✔ business profile');

  // 2. Clients
  const acme = await call('POST', '/clients', { name: 'Priya Mehta', email: 'priya@acmecorp.example', company: 'Acme Corp', address: 'Andheri East, Mumbai 400069', paymentTermsDays: 15 });
  const bloom = await call('POST', '/clients', { name: 'Rohan Gupta', email: 'rohan@bloomfoods.example', company: 'Bloom Foods', address: 'Sector 18, Noida 201301', paymentTermsDays: 30 });
  const nova = await call('POST', '/clients', { name: 'Sara Khan', email: 'sara@novalabs.example', company: 'Nova Labs', address: 'Banjara Hills, Hyderabad 500034', paymentTermsDays: 15 });
  console.log('✔ 3 clients');

  // 3. Projects
  const p = {
    web: await call('POST', '/projects', { clientId: acme._id, name: 'Website Redesign', hourlyRate: 1500, description: 'New marketing site in React' }),
    seo: await call('POST', '/projects', { clientId: acme._id, name: 'SEO Audit', hourlyRate: 1200 }),
    app: await call('POST', '/projects', { clientId: bloom._id, name: 'Mobile App UI', hourlyRate: 1800, description: 'Ordering app screens' }),
    brand: await call('POST', '/projects', { clientId: bloom._id, name: 'Brand Guidelines', hourlyRate: 1400 }),
    dash: await call('POST', '/projects', { clientId: nova._id, name: 'Analytics Dashboard', hourlyRate: 2000 }),
  };
  console.log('✔ 5 projects');

  // 4. ~40 time entries over the last 6 weeks
  const tasks = {
    web: ['Wireframes', 'Homepage layout', 'Responsive fixes', 'Client review call', 'Contact form'],
    seo: ['Keyword research', 'Technical audit', 'Meta tags'],
    app: ['Onboarding screens', 'Checkout flow', 'Design system', 'Prototype'],
    brand: ['Logo exploration', 'Colour palette', 'Typography'],
    dash: ['Chart components', 'API integration', 'Filters & export', 'Bug fixes'],
  };
  const keys = Object.keys(p);
  const created = { web: [], seo: [], app: [], brand: [], dash: [] };
  let n = 0;
  for (let day = 42; day >= 1; day--) {
    const date = daysAgo(day);
    if (date.getDay() === 0) continue; // Sundays off
    if (day % 3 === 0) continue;
    const key = keys[(day * 7) % keys.length];
    const startHour = 9 + (day % 4);
    const minutes = [60, 90, 120, 150, 180, 240][day % 6];
    const start = daysAgo(day, startHour, day % 2 ? 0 : 30);
    const end = new Date(start.getTime() + minutes * 60000);
    const list = tasks[key];
    const e = await call('POST', '/time/entries', {
      projectId: p[key]._id,
      description: list[day % list.length],
      startTime: start,
      endTime: end,
      billable: day % 11 !== 0,
    });
    created[key].push({ ...e, day });
    n++;
  }
  console.log(`✔ ${n} time entries`);

  const ids = (arr) => arr.filter((e) => e.billable).map((e) => e._id);
  const older = (arr, minDay) => arr.filter((e) => e.day >= minDay);

  // 5. Invoices in every state
  // a) PAID - Acme, issued ~5 weeks ago, paid 3 weeks ago
  const paid = await call('POST', '/invoices', {
    clientId: acme._id,
    timeEntryIds: ids(older(created.web, 28)),
    issueDate: daysAgo(35),
    notes: 'Thank you for your business!',
  });
  await call('POST', `/invoices/${paid._id}/send`);
  await call('POST', `/invoices/${paid._id}/mark-paid`, { paidAt: daysAgo(21) });

  // b) OVERDUE - Nova, issued 30 days ago with 15-day terms
  const overdue = await call('POST', '/invoices', {
    clientId: nova._id,
    timeEntryIds: ids(older(created.dash, 25)),
    issueDate: daysAgo(30),
  });
  await call('POST', `/invoices/${overdue._id}/send`); // already past due -> becomes overdue

  // c) SENT - Bloom, issued 5 days ago (30-day terms)
  const sent = await call('POST', '/invoices', {
    clientId: bloom._id,
    timeEntryIds: ids(older(created.app, 10)),
    extraLineItems: [{ description: 'Stock illustrations licence', quantity: 1, rate: 4500 }],
    issueDate: daysAgo(5),
  });
  await call('POST', `/invoices/${sent._id}/send`);

  // d) DRAFT - Acme SEO work
  await call('POST', '/invoices', { clientId: acme._id, timeEntryIds: ids(created.seo), discount: 500 });

  console.log('✔ 4 invoices (paid, overdue, sent, draft)');
  printLogin();
}

function printLogin() {
  console.log('\n🎉 Demo ready. Log in with:');
  console.log(`   Email:    ${DEMO.email}`);
  console.log(`   Password: ${DEMO.password}\n`);
}

main().catch((err) => {
  console.error('\n❌ Seed failed:', err.message);
  console.error('   Is everything running? (npm run dev, then check http://localhost:4000/health)');
  process.exit(1);
});
