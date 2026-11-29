// HTTP clients for calling other services' /internal routes.
import axios from 'axios';
import { config } from '../config.js';
import { HttpError } from '../lib/middleware.js';

const headers = { 'x-internal-key': config.internalKey };
const core = axios.create({ baseURL: config.coreUrl, headers, timeout: 60000 });
const auth = axios.create({ baseURL: config.authUrl, headers, timeout: 60000 });

// Turn errors from another service into a clean HttpError
async function call(promise, what) {
  try {
    const res = await promise;
    return res.data;
  } catch (err) {
    if (err.response) {
      throw new HttpError(err.response.status, err.response.data?.error?.message || `${what} failed`);
    }
    throw new HttpError(503, `${what}: service unavailable, please try again`);
  }
}

export const coreApi = {
  unbilledEntries: (userId, clientId) => call(core.get('/internal/entries/unbilled', { params: { userId, clientId } }), 'Loading time entries'),
  lookupEntries: (userId, ids) => call(core.post('/internal/entries/lookup', { userId, ids }), 'Loading time entries'),
  lockEntries: (userId, invoiceId, ids) => call(core.post('/internal/entries/lock', { userId, invoiceId, ids }), 'Locking time entries'),
  unlockEntries: (userId, invoiceId, ids) => call(core.post('/internal/entries/unlock', { userId, invoiceId, ids }), 'Unlocking time entries'),
  client: (userId, clientId) => call(core.get(`/internal/clients/${clientId}`, { params: { userId } }), 'Loading client'),
};

export const authApi = {
  user: (userId) => call(auth.get(`/internal/users/${userId}`), 'Loading profile'),
};
