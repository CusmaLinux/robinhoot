// Isolated rehearsal process: use real AppModule/controllers, bind loopback only.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { AppModule } = require('../../dist/app.module.js');
const { KYSELY_TOKEN } = require('../../dist/database/database.provider.js');
let app;
try {
  app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.listen(0, '127.0.0.1');
  process.send({ port: app.getHttpServer().address().port });
  process.on('SIGTERM', () => {
    void (async () => {
      await app.close();
      await app.get(KYSELY_TOKEN).destroy();
      process.exit(0);
    })();
  });
} catch {
  process.send?.({ error: 'Isolated API startup failed' });
  process.exit(1);
}
