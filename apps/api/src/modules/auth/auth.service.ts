import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { User } from '@prisma/client';
import type { UserRole } from '@etbs/shared';
import { ConflictError, UnauthorizedError } from '../../common/errors.js';
import type { AuthRepository } from './auth.repository.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

export interface AuthConfig {
  jwtSecret: string;
  jwtExpiresIn: string;
  bcryptRounds: number;
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface AuthResult {
  user: SafeUser;
  token: string;
}

function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly config: AuthConfig
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const existing = await this.repo.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, this.config.bcryptRounds);
    // Public registration always assigns USER role to prevent privilege escalation.
    const user = await this.repo.createUser({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'USER',
    });

    const token = this.signToken(user);
    return { user: toSafeUser(user), token };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.repo.findByEmail(input.email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const token = this.signToken(user);
    return { user: toSafeUser(user), token };
  }

  private signToken(user: User): string {
    return jwt.sign(
      {
        sub: user.id,
        role: user.role,
        email: user.email,
      },
      this.config.jwtSecret,
      {
        expiresIn: this.config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
      }
    );
  }
}
