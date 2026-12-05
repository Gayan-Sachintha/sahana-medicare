// Runs the demo seed only on a fresh database (the seed clears all tables).
import { PrismaClient } from '@prisma/client';
import { execSync } from 'node:child_process';

const prisma = new PrismaClient();
const users = await prisma.user.count();
await prisma.$disconnect();
if (users === 0) {
  console.log('Empty database: loading demo data...');
  execSync('npx tsx prisma/seed.ts', { stdio: 'inherit' });
} else {
  console.log(`Database has ${users} staff users: skipping seed.`);
}
