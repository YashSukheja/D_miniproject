import 'reflect-metadata';
import * as fs from 'fs';
import { join } from 'path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

// Load backend/.env without an extra dependency.
const envFile = join(process.cwd(), '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?(.*?)"?\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const uploads = join(process.cwd(), 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  app.useStaticAssets(uploads, { prefix: '/uploads' });
  const port = Number(process.env.PORT) || 4000;
  await app.listen(port);
  console.log(`Nagar API running on http://localhost:${port}/api`);
}
bootstrap();
