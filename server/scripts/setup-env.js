import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const destination = fileURLToPath(new URL('../.env', import.meta.url));
const content = [
  'NODE_ENV=development',
  'PORT=5000',
  'MONGODB_URI=mongodb://127.0.0.1:27018/codesync?replicaSet=rs0',
  `JWT_SECRET=${randomBytes(48).toString('hex')}`,
  'CLIENT_ORIGIN=http://localhost:5173',
  'EXECUTION_PROVIDER_URL=',
  'EXECUTION_PROVIDER_TOKEN=',
  '',
].join('\n');
try {
  await writeFile(destination, content, { flag: 'wx', mode: 0o600 });
  console.log(
    'Created server/.env with a random local JWT secret. Existing files are never overwritten.',
  );
} catch (error) {
  if (error.code === 'EEXIST') console.log('server/.env already exists; left unchanged.');
  else throw error;
}
