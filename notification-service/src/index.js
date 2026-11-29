// Notification service (:4004) - consumes events and sends emails over SMTP.
// Consumes: user.registered, invoice.sent, invoice.paid, invoice.overdue
import { createApp, finishApp, startServer } from './lib/server.js';
import routes from './routes.js';
import { registerConsumers } from './consumers.js';
import { startRetrySweeper } from './mailer.js';

const app = createApp();
app.use(routes);
finishApp(app);

startServer(app, {
  afterConnect: async () => {
    await registerConsumers();
    startRetrySweeper();
  },
});
