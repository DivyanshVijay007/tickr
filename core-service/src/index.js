// Core service (:4002) - clients, projects, time entries, live timer.
// Consumes: invoice.created, invoice.deleted
import { createApp, finishApp, startServer } from './lib/server.js';
import clientRoutes from './routes/clients.js';
import projectRoutes from './routes/projects.js';
import timeRoutes from './routes/time.js';
import internalRoutes from './routes/internal.js';
import { registerConsumers } from './events/consumers.js';

const app = createApp();
app.use(clientRoutes);
app.use(projectRoutes);
app.use(timeRoutes);
app.use(internalRoutes);
finishApp(app);

startServer(app, { afterConnect: registerConsumers });
