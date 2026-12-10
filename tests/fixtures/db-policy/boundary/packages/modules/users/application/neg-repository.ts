// Negative: a use-case builds the Drizzle repository itself instead of receiving the port. expect: arch/dep/application-ports persistence-file
import { createUserRepository } from '../adapters/user-repository.ts';

export const make = createUserRepository;
