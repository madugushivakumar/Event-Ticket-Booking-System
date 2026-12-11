import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL ?? 'admin@eventbook.local').trim().toLowerCase();
  const adminName = process.env.ADMIN_NAME ?? 'System Administrator';
  const adminPassword = process.env.ADMIN_PASSWORD ?? 'ChangeMeAdmin123!';
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? 10);

  const passwordHash = await bcrypt.hash(adminPassword, rounds);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { name: adminName, role: Role.ADMIN },
    create: {
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: Role.ADMIN,
    },
  });

  const sampleEvents = [
    {
      eventCode: 'CONC-HYD-2027-01',
      name: 'Symphony Under the Stars',
      description: 'An open-air orchestral and contemporary music night.',
      venue: 'Gachibowli Stadium, Hyderabad',
      category: 'concert',
      startDateTime: new Date('2027-03-15T19:00:00.000Z'),
      ticketPrice: '1499.00',
      totalSeats: 200,
      availableSeats: 200,
    },
    {
      eventCode: 'CONF-BLR-2027-02',
      name: 'Cloud & Distributed Systems Summit',
      description: 'Full-day engineering conference on resilient architectures.',
      venue: 'BIEC, Bengaluru',
      category: 'conference',
      startDateTime: new Date('2027-04-20T09:00:00.000Z'),
      ticketPrice: '2999.00',
      totalSeats: 150,
      availableSeats: 150,
    },
    {
      eventCode: 'SPRT-MUM-2027-03',
      name: 'Premier T20 Night Clash',
      description: 'Floodlit stadium cricket showdown.',
      venue: 'Wankhede Stadium, Mumbai',
      category: 'sports',
      startDateTime: new Date('2027-05-10T14:00:00.000Z'),
      ticketPrice: '1999.00',
      totalSeats: 500,
      availableSeats: 500,
    },
    {
      eventCode: 'THTR-DEL-2027-04',
      name: 'The Glass Menagerie',
      description: 'Classic modern drama performed live on stage.',
      venue: 'Kamani Auditorium, New Delhi',
      category: 'theatre',
      startDateTime: new Date('2027-06-05T18:30:00.000Z'),
      ticketPrice: '799.00',
      totalSeats: 120,
      availableSeats: 120,
    },
  ];

  for (const ev of sampleEvents) {
    await prisma.event.upsert({
      where: { eventCode: ev.eventCode },
      update: {},
      create: ev,
    });
  }

  console.log(`Seeded admin (${admin.email}) and ${sampleEvents.length} sample events.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
