import mongoose from 'mongoose';
import { config } from '../config/index.js';
import { User } from '../models/user.js';
import { logger } from './logger.js';

const firstNames = [
  'Jean', 'Marie', 'Pierre', 'Sophie', 'Lucas', 'Emma', 'Thomas', 'Léa',
  'Nicolas', 'Camille', 'Antoine', 'Julie', 'Maxime', 'Chloé', 'Alexandre',
  'Manon', 'Guillaume', 'Sarah', 'Julien', 'Laura', 'Romain', 'Pauline',
  'Mathieu', 'Marine', 'Vincent', 'Anaïs', 'Florian', 'Clara', 'Adrien', 'Inès',
];

const lastNames = [
  'Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit',
  'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Lefebvre', 'Michel',
  'Garcia', 'David', 'Bertrand', 'Roux', 'Vincent', 'Fournier', 'Morel',
  'Girard', 'André', 'Mercier', 'Dupont', 'Lambert', 'Bonnet', 'François',
  'Martinez', 'Legrand',
];

const cities = [
  'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Nice', 'Nantes', 'Strasbourg',
  'Montpellier', 'Bordeaux', 'Lille', 'Rennes', 'Reims', 'Saint-Étienne',
  'Toulon', 'Le Havre', 'Grenoble', 'Dijon', 'Angers', 'Nîmes', 'Clermont-Ferrand',
];

const streets = [
  'Rue de la Paix', 'Avenue des Champs-Élysées', 'Boulevard Saint-Germain',
  'Rue du Faubourg Saint-Honoré', 'Place de la République', 'Rue de Rivoli',
  'Avenue Victor Hugo', 'Rue de la Liberté', 'Boulevard Haussmann', 'Rue Nationale',
];

function randomElement<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomDigits(n: number): string {
  return Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
}

function generateUser(index: number): {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string;
  address: string;
  city: string;
  zipCode: string;
  phone: string;
  socialSecurityNumber: string;
} {
  const firstName = randomElement(firstNames);
  const lastName = randomElement(lastNames);
  const city = randomElement(cities);

  return {
    userId: `user_${String(index + 1).padStart(5, '0')}`,
    firstName,
    lastName,
    email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${index}@example.fr`,
    dateOfBirth: `${1960 + Math.floor(Math.random() * 40)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`,
    address: `${1 + Math.floor(Math.random() * 150)} ${randomElement(streets)}`,
    city,
    zipCode: randomDigits(5),
    phone: `+33${randomDigits(9)}`,
    socialSecurityNumber: `${Math.random() > 0.5 ? '1' : '2'}${randomDigits(12)}`,
  };
}

export async function seedUsers(count: number = 1500): Promise<void> {
  const existing = await User.countDocuments();
  if (existing >= count) {
    logger.info(`Already ${existing} users in database, skipping seed`);
    return;
  }

  logger.info(`Seeding ${count} users...`);
  const users = Array.from({ length: count }, (_, i) => generateUser(i));

  await User.insertMany(users, { ordered: false }).catch((err) => {
    if (err.code !== 11000) throw err;
    logger.info('Some users already existed, skipping duplicates');
  });

  logger.info(`Seeded ${count} users`);
}

// Run directly
if (require.main === module) {
  mongoose
    .connect(config.mongodb.uri)
    .then(() => seedUsers())
    .then(() => mongoose.disconnect())
    .then(() => logger.info('Seed complete'))
    .catch((err) => {
      logger.error('Seed failed', { error: err.message });
      process.exit(1);
    });
}
