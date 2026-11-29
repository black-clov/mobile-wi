import { BadRequestException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { RoleCode as PrismaRole, User, UserRole } from '@prisma/client';
import { isStaff, type RoleCode } from '@wirky/shared';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { randomUUID } from 'node:crypto';
import { AnalyticsService } from '../../common/analytics.service';
import { AuditService } from '../../common/audit';
import type { AccessTokenPayload } from '../../common/auth';
import { decrypt, encrypt, randomCode, randomToken, sha256 } from '../../common/crypto';
import { MailService } from '../../common/mail.service';
import { PrismaService } from '../../common/prisma.service';
import { problem } from '../../common/problem.filter';
import { env } from '../../config/env';

/** AU-03 */
export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;
/** AU-01 */
const INVITATION_TTL_MS = 72 * 3600 * 1000;
/** AU-04 */
const RESET_TTL_MS = 3600 * 1000;
const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

/** Argon2id parameters (OWASP recommended minimums). */
const ARGON_OPTS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export interface ClientContext {
  ip?: string | null;
  userAgent?: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  locale: 'fr' | 'en';
  roles: RoleCode[];
  personId: string | null;
  firstName: string;
  lastName: string;
  isStaff: boolean;
}

export type LoginResult =
  | {
      status: 'ok';
      accessToken: string;
      refreshToken: string;
      expiresIn: number;
      user: SessionUser;
    }
  | { status: '2fa_required'; challengeToken: string }
  | { status: '2fa_setup'; challengeToken: string; otpauthUrl: string; secret: string };

type UserWithRelations = User & {
  roles: UserRole[];
  person: { id: string; firstName: string; lastName: string } | null;
  staffProfile: { firstName: string; lastName: string } | null;
};

const userInclude = {
  roles: true,
  person: { select: { id: true, firstName: true, lastName: true } },
  staffProfile: { select: { firstName: true, lastName: true } },
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly analytics: AnalyticsService,
  ) {}

  hashPassword(password: string): Promise<string> {
    return argon2.hash(password, ARGON_OPTS);
  }

  // ───────────── Login (AU-02, AU-04, AU-05) ─────────────

  async login(email: string, password: string, ctx: ClientContext): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({ where: { email }, include: userInclude });
    const invalid = () =>
      new UnauthorizedException({
        title: 'Email or password is incorrect',
        code: 'invalid_credentials',
      });

    if (!user || !user.isActive || user.deletedAt || !user.passwordHash) {
      // Spend similar time to avoid user enumeration through timing.
      await argon2.hash(password, ARGON_OPTS);
      throw invalid();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw problem(
        HttpStatus.TOO_MANY_REQUESTS,
        'account_locked',
        'Too many failed attempts. Try again in 15 minutes.',
      );
    }
    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) {
      const failed = user.failedLoginCount + 1;
      const locked = failed >= MAX_FAILED_LOGINS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: locked ? 0 : failed,
          lockedUntil: locked ? new Date(Date.now() + LOCKOUT_MS) : null,
        },
      });
      await this.audit.log({
        actorType: 'user',
        actorId: user.id,
        action: 'auth.login_failed',
        entity: 'user',
        entityId: user.id,
        ip: ctx.ip,
        after: { locked },
      });
      throw invalid();
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    return this.afterPrimaryFactor(user, ctx);
  }

  private async afterPrimaryFactor(
    user: UserWithRelations,
    ctx: ClientContext,
  ): Promise<LoginResult> {
    const roles = user.roles.map((r) => r.role as RoleCode);
    if (isStaff(roles)) {
      const challengeToken = await this.jwt.signAsync(
        { sub: user.id, typ: 'challenge' },
        { secret: env().JWT_ACCESS_SECRET, expiresIn: 300 },
      );
      if (user.totpEnabled && user.totpSecret) return { status: '2fa_required', challengeToken };
      // First staff login: enrol TOTP (AU-05). The secret is stored encrypted and enabled on first valid code.
      const secret = authenticator.generateSecret();
      await this.prisma.user.update({
        where: { id: user.id },
        data: { totpSecret: encrypt(secret), totpEnabled: false },
      });
      const otpauthUrl = authenticator.keyuri(user.email, 'WIRKY Connect', secret);
      return { status: '2fa_setup', challengeToken, otpauthUrl, secret };
    }
    return this.completeLogin(user, ctx);
  }

  async verifyTwoFactor(
    challengeToken: string,
    code: string,
    ctx: ClientContext,
  ): Promise<LoginResult> {
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; typ: string }>(challengeToken, {
        secret: env().JWT_ACCESS_SECRET,
      });
      if (payload.typ !== 'challenge') throw new Error('wrong type');
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException({
        title: 'Sign-in expired, please start again',
        code: 'challenge_expired',
      });
    }
    const user = await this.prisma.user.findUnique({ where: { id: sub }, include: userInclude });
    if (!user?.totpSecret || !user.isActive) throw new UnauthorizedException();
    authenticator.options = { window: 1 };
    if (!authenticator.verify({ token: code, secret: decrypt(user.totpSecret) })) {
      await this.audit.log({
        actorType: 'user',
        actorId: user.id,
        action: 'auth.2fa_failed',
        entity: 'user',
        entityId: user.id,
        ip: ctx.ip,
      });
      throw new UnauthorizedException({ title: 'The code is incorrect', code: 'invalid_2fa_code' });
    }
    if (!user.totpEnabled) {
      await this.prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
      await this.audit.log({
        actorType: 'user',
        actorId: user.id,
        action: 'auth.2fa_enrolled',
        entity: 'user',
        entityId: user.id,
        ip: ctx.ip,
      });
    }
    return this.completeLogin(user, ctx);
  }

  private async completeLogin(user: UserWithRelations, ctx: ClientContext): Promise<LoginResult> {
    const tokens = await this.issueTokens(user, ctx, randomUUID());
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({
      actorType: 'user',
      actorId: user.id,
      action: 'auth.login',
      entity: 'user',
      entityId: user.id,
      ip: ctx.ip,
    });
    await this.analytics.track('login', user.id, {
      staff: isStaff(user.roles.map((r) => r.role as RoleCode)),
    });
    return { status: 'ok', ...tokens, user: this.toSessionUser(user) };
  }

  toSessionUser(user: UserWithRelations): SessionUser {
    const roles = user.roles.map((r) => r.role as RoleCode);
    const names = user.person ?? user.staffProfile ?? { firstName: '', lastName: '' };
    return {
      id: user.id,
      email: user.email,
      locale: user.locale,
      roles,
      personId: user.person?.id ?? null,
      firstName: names.firstName,
      lastName: names.lastName,
      isStaff: isStaff(roles),
    };
  }

  private async issueTokens(user: UserWithRelations, ctx: ClientContext, familyId: string) {
    const payload: AccessTokenPayload = {
      sub: user.id,
      roles: user.roles.map((r) => r.role as RoleCode),
      pid: user.person?.id ?? null,
      sa: user.roles.filter((r) => r.scope === 'all').map((r) => r.role as RoleCode),
      typ: 'access',
    };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: env().JWT_ACCESS_SECRET,
      expiresIn: ACCESS_TTL_SECONDS,
    });
    const refreshToken = randomToken();
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        ip: ctx.ip ?? null,
        userAgent: ctx.userAgent?.slice(0, 300) ?? null,
      },
    });
    return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS };
  }

  // ───────────── Refresh and logout (AU-03, SE-02) ─────────────

  async refresh(refreshToken: string, ctx: ClientContext) {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (!row)
      throw new UnauthorizedException({ title: 'Session expired', code: 'refresh_invalid' });
    if (row.revokedAt || row.replacedAt) {
      // Reuse of an old token: someone may have stolen it. Revoke the whole session family.
      await this.prisma.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        actorType: 'system',
        action: 'auth.refresh_reuse_detected',
        entity: 'user',
        entityId: row.userId,
        ip: ctx.ip,
      });
      throw new UnauthorizedException({ title: 'Session expired', code: 'refresh_reused' });
    }
    if (row.expiresAt < new Date())
      throw new UnauthorizedException({ title: 'Session expired', code: 'refresh_expired' });

    const user = await this.prisma.user.findUnique({
      where: { id: row.userId },
      include: userInclude,
    });
    if (!user || !user.isActive || user.deletedAt) throw new UnauthorizedException();

    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { replacedAt: new Date() },
    });
    const tokens = await this.issueTokens(user, ctx, row.familyId);
    return { status: 'ok' as const, ...tokens, user: this.toSessionUser(user) };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (row) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  /** Runbook: "revoking all sessions for a user". */
  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ───────────── Invitations and password reset (AU-01, AU-04) ─────────────

  async sendInvitation(userId: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: userInclude,
    });
    const token = randomToken();
    await this.prisma.userToken.updateMany({
      where: { userId, type: 'invitation', usedAt: null },
      data: { usedAt: new Date() },
    });
    await this.prisma.userToken.create({
      data: {
        userId,
        type: 'invitation',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });
    const session = this.toSessionUser(user);
    const base = session.isStaff ? env().ADMIN_PUBLIC_URL : env().APP_PUBLIC_URL;
    await this.mail.send(user.email, 'invitation', user.locale, {
      firstName: session.firstName || user.email,
      url: `${base}/set-password?token=${encodeURIComponent(token)}`,
    });
  }

  private async consumeUserToken(token: string, type: 'invitation' | 'password_reset') {
    const row = await this.prisma.userToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.type !== type || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException({
        title: 'This link has expired or was already used',
        code: 'link_invalid',
      });
    }
    await this.prisma.userToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    return row;
  }

  async acceptInvitation(
    token: string,
    password: string,
    ctx: ClientContext,
  ): Promise<LoginResult> {
    const row = await this.consumeUserToken(token, 'invitation');
    await this.prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash: await this.hashPassword(password) },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: row.userId,
      action: 'auth.invitation_accepted',
      entity: 'user',
      entityId: row.userId,
      ip: ctx.ip,
    });
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: row.userId },
      include: userInclude,
    });
    return this.afterPrimaryFactor(user, ctx);
  }

  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Same response whether or not the account exists (no enumeration).
    if (!user || !user.isActive || user.deletedAt) return;
    const token = randomToken();
    await this.prisma.userToken.create({
      data: {
        userId: user.id,
        type: 'password_reset',
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      },
    });
    const staff = await this.prisma.userRole.count({
      where: {
        userId: user.id,
        role: {
          in: ['recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin'] as PrismaRole[],
        },
      },
    });
    const base = staff ? env().ADMIN_PUBLIC_URL : env().APP_PUBLIC_URL;
    await this.mail.send(user.email, 'passwordReset', user.locale, {
      url: `${base}/reset-password?token=${encodeURIComponent(token)}`,
    });
  }

  async resetPassword(token: string, password: string, ctx: ClientContext): Promise<void> {
    const row = await this.consumeUserToken(token, 'password_reset');
    await this.prisma.user.update({
      where: { id: row.userId },
      data: {
        passwordHash: await this.hashPassword(password),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await this.revokeAllSessions(row.userId);
    await this.audit.log({
      actorType: 'user',
      actorId: row.userId,
      action: 'auth.password_reset',
      entity: 'user',
      entityId: row.userId,
      ip: ctx.ip,
    });
  }

  async changePassword(userId: string, current: string, next: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash || !(await argon2.verify(user.passwordHash, current))) {
      throw new BadRequestException({
        title: 'Current password is incorrect',
        errors: [{ field: 'currentPassword', message: 'Incorrect password' }],
      });
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await this.hashPassword(next) },
    });
  }

  // ───────────── Email one-time code (AU-02) ─────────────

  async requestLoginCode(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive || user.deletedAt) return;
    const code = randomCode(6);
    await this.prisma.userToken.updateMany({
      where: { userId: user.id, type: 'login_code', usedAt: null },
      data: { usedAt: new Date() },
    });
    // The row id salts the hash, so two identical codes never collide on the unique index.
    const id = randomUUID();
    await this.prisma.userToken.create({
      data: {
        id,
        userId: user.id,
        type: 'login_code',
        tokenHash: sha256(`${id}:${code}`),
        expiresAt: new Date(Date.now() + LOGIN_CODE_TTL_MS),
      },
    });
    await this.mail.send(user.email, 'loginCode', user.locale, { code });
  }

  async verifyLoginCode(email: string, code: string, ctx: ClientContext): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({ where: { email }, include: userInclude });
    const invalid = new UnauthorizedException({
      title: 'The code is incorrect or expired',
      code: 'invalid_login_code',
    });
    if (!user || !user.isActive) throw invalid;
    const row = await this.prisma.userToken.findFirst({
      where: { userId: user.id, type: 'login_code', usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!row) throw invalid;
    if (row.tokenHash !== sha256(`${row.id}:${code}`)) {
      const attempts = row.attempts + 1;
      await this.prisma.userToken.update({
        where: { id: row.id },
        data: { attempts, usedAt: attempts >= 5 ? new Date() : null },
      });
      throw invalid;
    }
    await this.prisma.userToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    return this.afterPrimaryFactor(user, ctx);
  }
}
