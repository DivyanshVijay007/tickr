// Invoice service (:4003) - invoices, numbering, PDF, lifecycle, overdue job, dashboard.
// Publishes: invoice.created, invoice.deleted, invoice.sent, invoice.paid, invoice.overdue
import { createApp, finishApp, startServer } from './lib/server.js';
import publicRoutes from './routes/public.js';
import invoiceRoutes from './routes/invoices.js';
import dashboardRoutes from './routes/dashboard.js';
import { scheduleOverdueJob } from './services/overdue.js';

const app = createApp();
app.use(publicRoutes); // must come first: no login needed
app.use(invoiceRoutes);
app.use(dashboardRoutes);
finishApp(app);

startServer(app, { afterConnect: scheduleOverdueJob });
