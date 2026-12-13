import { register } from 'tsx/esm/api';

const unregister = register();

try {
  const { startServer } = await import('./apps/server/src/index.ts');
  await startServer();
} catch (error) {
  console.error('Failed to start Git History Explorer server:', error);
  unregister();
  process.exit(1);
}
