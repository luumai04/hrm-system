import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/shared/schema.ts', './src/modules/*/models/schema.ts'],
  out: './drizzle',
});
