// All money math happens on the server - the client's totals are never trusted.
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function computeTotals(lineItems, taxRate = 0, discount = 0) {
  const items = lineItems.map((li) => ({ ...li, quantity: round2(li.quantity), rate: round2(li.rate), amount: round2(li.quantity * li.rate) }));
  const subtotal = round2(items.reduce((s, li) => s + li.amount, 0));
  const safeDiscount = Math.min(round2(discount), subtotal);
  const taxable = subtotal - safeDiscount; // discount is applied before tax
  const taxAmount = round2((taxable * taxRate) / 100);
  return { lineItems: items, subtotal, discount: safeDiscount, taxRate, taxAmount, total: round2(taxable + taxAmount) };
}

const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

/** Groups time entries by project: one line item per project (hours x rate). */
export function lineItemsFromEntries(entries) {
  const byProject = new Map();
  for (const e of entries) {
    const key = String(e.projectId);
    if (!byProject.has(key)) byProject.set(key, { projectName: e.projectName, rate: e.hourlyRate, minutes: 0, ids: [], first: e.startTime, last: e.startTime });
    const g = byProject.get(key);
    g.minutes += e.durationMinutes;
    g.ids.push(String(e._id));
    if (new Date(e.startTime) < new Date(g.first)) g.first = e.startTime;
    if (new Date(e.startTime) > new Date(g.last)) g.last = e.startTime;
  }
  return [...byProject.values()].map((g) => {
    const quantity = round2(g.minutes / 60);
    const range = fmtDate(g.first) === fmtDate(g.last) ? fmtDate(g.first) : `${fmtDate(g.first)} - ${fmtDate(g.last)}`;
    return {
      description: `${g.projectName} (${range})`,
      quantity,
      rate: g.rate,
      amount: round2(quantity * g.rate),
      timeEntryIds: g.ids,
    };
  });
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
