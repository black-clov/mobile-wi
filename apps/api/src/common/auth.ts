import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { RoleCode } from '@wirky/shared';
import { STAFF_ROLES } from '@wirky/shared';
import type { Request } from 'express';
import { env } from '../config/env';

export interface AuthUser {
  userId: string;
  roles: RoleCode[];
  personId: string | null;
  /** Roles granted with scope "all" (e.g. recruiter seeing all processes). */
  scopeAll: RoleCode[];
}

export interface AccessTokenPayload {
  sub: string;
  roles: RoleCode[];
  pid: string | null;
  sa?: RoleCode[];
  typ: 'access';
}

export type AuthedRequest = Request & { user?: AuthUser; requestId?: string };

const IS_PUBLIC = 'isPublic';
const ROLES = 'roles';

/** Route needs no access token (public or token-in-URL endpoints). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route is limited to these roles (SE-03). */
export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES, roles);

/** Shortcut: any WIRKY staff role. */
export const StaffOnly = () => Roles(...STAFF_ROLES);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.user) throw new UnauthorizedException();
  return req.user;
});

/**
 * Global guard: every route requires a valid access token unless marked @Public(),
 * then role checks from @Roles(). Record-level checks (own data, own portfolio) live in services.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer '))
      throw new UnauthorizedException({ title: 'Sign-in required' });

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(header.slice(7), {
        secret: env().JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedException({ title: 'Session expired', code: 'token_expired' });
    }
    if (payload.typ !== 'access') throw new UnauthorizedException();
    req.user = {
      userId: payload.sub,
      roles: payload.roles,
      personId: payload.pid,
      scopeAll: payload.sa ?? [],
    };

    const required = this.reflector.getAllAndOverride<RoleCode[] | undefined>(ROLES, targets);
    if (required?.length && !required.some((r) => payload.roles.includes(r))) {
      throw new ForbiddenException({ title: 'You do not have access to this' });
    }
    return true;
  }
}

export function hasRole(user: AuthUser, ...roles: RoleCode[]): boolean {
  return roles.some((r) => user.roles.includes(r));
}

/** Requires the signed-in user to be a person (candidate/consultant). */
export function requirePerson(user: AuthUser): string {
  if (!user.personId)
    throw new ForbiddenException({ title: 'Only candidates and consultants can do this' });
  return user.personId;
}
