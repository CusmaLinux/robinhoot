import { Injectable, Inject, UnauthorizedException } from '@nestjs/common';
import type {
  LoginUseCasePort,
  LoginInput,
  LoginOutput,
  TeacherSessionGrant,
} from '../ports/in/login.use-case';
import type { UserRepositoryPort } from '../ports/out/user.repository.port';
import { USER_REPOSITORY_PORT } from '../ports/out/user.repository.port';
import type { BcryptServicePort } from '../ports/out/bcrypt.service.port';
import { BCRYPT_SERVICE_PORT } from '../ports/out/bcrypt.service.port';
import type { JwtServicePort } from '../ports/out/jwt.service.port';
import { JWT_SERVICE_PORT } from '../ports/out/jwt.service.port';
import { TeacherSessionService } from './teacher-session.service';

@Injectable()
export class LoginService implements LoginUseCasePort {
  constructor(
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: UserRepositoryPort,
    @Inject(BCRYPT_SERVICE_PORT)
    private readonly bcryptService: BcryptServicePort,
    @Inject(JWT_SERVICE_PORT) private readonly jwtService: JwtServicePort,
    private readonly sessions: TeacherSessionService,
  ) {}

  async execute(input: LoginInput): Promise<LoginOutput | TeacherSessionGrant> {
    const canonicalEmail = input.email.toLowerCase();
    const user =
      (await this.userRepository.findByEmail(input.email)) ??
      (canonicalEmail !== input.email
        ? await this.userRepository.findByEmail(canonicalEmail)
        : null);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await this.bcryptService.compare(
      input.password,
      user.passwordHash,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (input.rememberMe !== undefined)
      return this.sessions.start(user, input.rememberMe);

    const accessToken = this.jwtService.sign({
      sub: user.id,
      email: user.email,
      roles: user.roles,
      tokenVersion: user.tokenVersion,
    });

    return { accessToken };
  }
}
