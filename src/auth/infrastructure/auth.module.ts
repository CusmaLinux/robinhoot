import { PublicFormRiskModule } from '../../public-form-risk/infrastructure/public-form-risk.module';
import { Module, Global } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './adapters/in/auth.controller';
import { JwtAuthGuard } from './adapters/in/jwt-auth.guard';
import { RolesGuard } from './adapters/in/roles.guard';
import { JwtNestJsAdapter } from './adapters/out/jwt-nestjs.adapter';
import { BcryptAdapter } from './adapters/out/bcrypt.adapter';
import { UserKyselyAdapter } from './adapters/out/user.kysely.adapter';
import { LoginService } from '../application/services/login.service';
import { RegisterService } from '../application/services/register.service';
import { ValidateTokenService } from '../application/services/validate-token.service';
import { LogoutService } from '../application/services/logout.service';
import { LOGIN_USE_CASE_PORT } from '../application/ports/in/login.use-case';
import { REGISTER_USE_CASE_PORT } from '../application/ports/in/register.use-case';
import { VALIDATE_TOKEN_USE_CASE_PORT } from '../application/ports/in/validate-token.use-case';
import { LOGOUT_USE_CASE_PORT } from '../application/ports/in/logout.use-case';
import { JWT_SERVICE_PORT } from '../application/ports/out/jwt.service.port';
import { BCRYPT_SERVICE_PORT } from '../application/ports/out/bcrypt.service.port';
import { USER_REPOSITORY_PORT } from '../application/ports/out/user.repository.port';
import { TeacherSessionService } from '../application/services/teacher-session.service';
import { TeacherSessionKyselyAdapter } from './adapters/out/teacher-session.kysely.adapter';
import { TEACHER_SESSION_REPOSITORY_PORT } from '../application/ports/out/teacher-session.repository.port';
import { ACCESS_TOKEN_SECONDS } from '../domain/teacher-session';

import {
  TEACHER_REGISTRATION_POLICY,
  TEACHER_VERIFICATION_MAIL,
  TEACHER_VERIFICATION_REPOSITORY,
} from '../application/ports/out/teacher-verification.port';
import { TeacherVerificationService } from '../application/services/teacher-verification.service';
import { TeacherVerificationKyselyAdapter } from './adapters/out/teacher-verification.kysely.adapter';
import { GmailTeacherVerificationAdapter } from './adapters/out/gmail-teacher-verification.adapter';
import { teacherRegistrationPolicy } from './teacher-registration.config';

@Global()
@Module({
  imports: [
    PublicFormRiskModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: ACCESS_TOKEN_SECONDS },
    }),
  ],
  controllers: [AuthController],
  providers: [
    // Use cases
    LoginService,
    RegisterService,
    ValidateTokenService,
    LogoutService,
    TeacherSessionService,
    TeacherVerificationService,
    {
      provide: TEACHER_REGISTRATION_POLICY,
      useFactory: teacherRegistrationPolicy,
    },
    {
      provide: TEACHER_VERIFICATION_MAIL,
      useClass: GmailTeacherVerificationAdapter,
    },
    {
      provide: TEACHER_VERIFICATION_REPOSITORY,
      useClass: TeacherVerificationKyselyAdapter,
    },
    // Port tokens (useExisting maps Symbol → Service class for @Inject resolution)
    { provide: LOGIN_USE_CASE_PORT, useExisting: LoginService },
    { provide: REGISTER_USE_CASE_PORT, useExisting: RegisterService },
    {
      provide: VALIDATE_TOKEN_USE_CASE_PORT,
      useExisting: ValidateTokenService,
    },
    { provide: LOGOUT_USE_CASE_PORT, useExisting: LogoutService },
    {
      provide: TEACHER_SESSION_REPOSITORY_PORT,
      useClass: TeacherSessionKyselyAdapter,
    },
    // Outbound port → adapter bindings
    {
      provide: JWT_SERVICE_PORT,
      useClass: JwtNestJsAdapter,
    },
    {
      provide: BCRYPT_SERVICE_PORT,
      useClass: BcryptAdapter,
    },
    {
      provide: USER_REPOSITORY_PORT,
      useClass: UserKyselyAdapter,
    },
    // Global guards
    {
      provide: 'APP_GUARD',
      useClass: JwtAuthGuard,
    },
    {
      provide: 'APP_GUARD',
      useClass: RolesGuard,
    },
  ],
  exports: [
    VALIDATE_TOKEN_USE_CASE_PORT,
    AuthModule,
    JWT_SERVICE_PORT,
    BCRYPT_SERVICE_PORT,
    USER_REPOSITORY_PORT,
  ],
})
export class AuthModule {}
