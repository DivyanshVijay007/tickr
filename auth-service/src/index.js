// Auth service (:4001) - users, register, login, business profile.
// Publishes: user.registered
import { createApp, finishApp, startServer } from './lib/server.js';
import authRoutes from './routes/auth.js';
import internalRoutes from './routes/internal.js';

const app = createApp();
app.use(authRoutes);
app.use(internalRoutes);
finishApp(app);

startServer(app);
