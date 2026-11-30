// Turns an event into one readable line for the activity feed.
const money = (amount, currency = 'INR') => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount || 0);
  } catch {
    return `${currency} ${amount}`;
  }
};

export function describe(event) {
  const d = event.data || {};
  switch (event.type) {
    case 'user.registered':
      return `Welcome! Account created for ${d.name || d.email}`;
    case 'invoice.created':
      return `Invoice ${d.number} created${d.timeEntryIds?.length ? ` from ${d.timeEntryIds.length} time entries` : ''}`;
    case 'invoice.sent':
      return `Invoice ${d.number} sent to ${d.clientName || d.clientEmail} (${money(d.total, d.currency)})`;
    case 'invoice.paid':
      return `Invoice ${d.number} marked paid - ${money(d.total, d.currency)} received`;
    case 'invoice.overdue':
      return `Invoice ${d.number} is overdue - reminder sent to ${d.clientName || d.clientEmail}`;
    case 'invoice.deleted':
      return 'A draft invoice was deleted and its hours were released';
    default:
      return event.type;
  }
}
