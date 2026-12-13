import { loadAppConfig } from './config/env.js';
import { buildApp } from './app.js';

export async function startServer() {
  const config = loadAppConfig();
  const { app } = await buildApp();

  await app.listen({
    port: config.port,
    host: config.host,
  });

  console.log(
    `Git History Explorer server listening on http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`,
  );
  console.log(`Repo cache directory: ${config.repoCacheDir}`);

  return app;
}

const isMainModule =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() || '');

if (isMainModule) {
  startServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
