// Installs dependencies in the root and in every service + the frontend.
import { execSync } from 'node:child_process';

const dirs = ['.', 'gateway', 'auth-service', 'core-service', 'invoice-service', 'notification-service', 'activity-service', 'frontend'];

for (const dir of dirs) {
  console.log(`\n>>> npm install in ${dir}`);
  execSync('npm install', { cwd: dir, stdio: 'inherit' });
}
console.log('\nAll dependencies installed.');
