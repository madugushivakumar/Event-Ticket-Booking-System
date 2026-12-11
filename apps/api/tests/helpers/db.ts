import { PrismaClient } from '@prisma/client';

const testDbUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:55432/event_booking_test?schema=public';

process.env.DATABASE_URL = testDbUrl;

export const testPrisma = new PrismaClient({
  datasources: {
    db: { url: testDbUrl },
  },
});

export async function resetDatabase(): Promise<void> {
  await testPrisma.booking.deleteMany();
  await testPrisma.event.deleteMany();
  await testPrisma.user.deleteMany();
}
