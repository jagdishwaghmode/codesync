import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

// Real MongoDB for local development with durable workspace-local data.
const databasePath = resolve('.local-mongo/rs0-27018');
await mkdir(databasePath, { recursive: true });
const replica = await MongoMemoryReplSet.create({
  instanceOpts: [{ port: 27018, dbPath: databasePath }],
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
});
if (replica.servers[0].instanceInfo.port !== 27018) {
  await replica.stop({ doCleanup: false });
  throw new Error(
    'Port 27018 is unavailable. Stop the conflicting process or configure your own replica set.',
  );
}
console.log('Local MongoDB replica set ready on port 27018. Keep this terminal open.');
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  await replica.stop({ doCleanup: false });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
