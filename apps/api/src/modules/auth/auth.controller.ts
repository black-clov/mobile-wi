import {
  Body,
  Controller,
  HttpCode,
  Module,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  forgotPasswordSchema,
  invitationAcceptSchema,
  loginCodeRequestSchema,
  loginCodeVerifySchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  twoFactorVerifySchema,
  ROLE_CODES,
} from '@wirky/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { AuditEntity, SkipAutoAudit } from '../../common/audit';
import { Public, type AuthedRequest } from '../../common/auth';
import { ApiZodBody, ApiZodResponse, zod } from '../../common/zod';
import { env } from '../../config/env';
import { AuthService, REFRESH_TTL_MS, type ClientContext, type LoginResult } from './auth.service';

/** Section 9: 10 requests/min per IP on auth endpoints. */
const AUTH_LIMIT = { default: { limit: () => env().AUTH_RATE_LIMIT_PER_MIN, ttl: 60_000 } };

export const sessionUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  locale: z.enum(['fr', 'en']),
  roles: z.array(z.enum(ROLE_CODES)),
  personId: z.string().nullable(),
  firstName: z.string(),
  lastName: z.string(),
  isStaff: z.boolean(),
});

export const loginResultSchema = z.object({
  status: z.enum(['ok', '2fa_required', '2fa_setup']),
  accessToken: z.string().optional(),
  refreshToken: z
    .string()
    .optional()
    .describe('Only for native clients; web clients get an httpOnly cookie'),
  expiresIn: z.number().optional(),
  user: sessionUserSchema.optional(),
  challengeToken: z.string().optional(),
  otpauthUrl: z.string().optional(),
  secret: z.string().optional(),
});

/** Web clients identify themselves so each gets its own httpOnly refresh cookie. */
type WebClient = 'admin' | 'app';

function webClient(req: AuthedRequest): WebClient | null {
  const h = req.headers['x-client'];
  return h === 'admin' || h === 'app' ? h : null;
}

const cookieName = (client: WebClient) => `wirky_rt_${client}`;

function ctxOf(req: AuthedRequest): ClientContext {
  return { ip: req.ip ?? null, userAgent: req.headers['user-agent'] ?? null };
}

@ApiTags('auth')
@Public()
@Throttle(AUTH_LIMIT)
@AuditEntity('user')
@SkipAutoAudit() // the auth service writes its own audit entries
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Sends tokens: web clients get the refresh token as an httpOnly cookie only. */
  private respond(req: AuthedRequest, res: Response, result: LoginResult) {
    const client = webClient(req);
    if (result.status === 'ok' && client) {
      res.cookie(cookieName(client), result.refreshToken, {
        httpOnly: true,
        secure: env().NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/api/v1/auth',
        maxAge: REFRESH_TTL_MS,
      });
      const { refreshToken: _omit, ...rest } = result;
      return rest;
    }
    return result;
  }

  @Post('login')
  @HttpCode(200)
  @ApiZodBody(loginSchema)
  @ApiZodResponse(loginResultSchema)
  async login(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(zod(loginSchema)) body: z.infer<typeof loginSchema>,
  ) {
    return this.respond(req, res, await this.auth.login(body.email, body.password, ctxOf(req)));
  }

  @Post('2fa/verify')
  @HttpCode(200)
  @ApiZodBody(twoFactorVerifySchema)
  @ApiZodResponse(loginResultSchema)
  async verify2fa(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(zod(twoFactorVerifySchema)) body: z.infer<typeof twoFactorVerifySchema>,
  ) {
    return this.respond(
      req,
      res,
      await this.auth.verifyTwoFactor(body.challengeToken, body.code, ctxOf(req)),
    );
  }

  @Post('login-code/request')
  @HttpCode(202)
  @ApiZodBody(loginCodeRequestSchema)
  async requestCode(
    @Body(zod(loginCodeRequestSchema)) body: z.infer<typeof loginCodeRequestSchema>,
  ) {
    await this.auth.requestLoginCode(body.email);
    return { status: 'sent' };
  }

  @Post('login-code/verify')
  @HttpCode(200)
  @ApiZodBody(loginCodeVerifySchema)
  @ApiZodResponse(loginResultSchema)
  async verifyCode(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(zod(loginCodeVerifySchema)) body: z.infer<typeof loginCodeVerifySchema>,
  ) {
    return this.respond(
      req,
      res,
      await this.auth.verifyLoginCode(body.email, body.code, ctxOf(req)),
    );
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiZodBody(refreshSchema)
  @ApiZodResponse(loginResultSchema)
  async refresh(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(zod(refreshSchema)) body: z.infer<typeof refreshSchema>,
  ) {
    const client = webClient(req);
    const token =
      body.refreshToken ??
      (client ? (req.cookies?.[cookieName(client)] as string | undefined) : undefined);
    if (!token)
      throw new UnauthorizedException({ title: 'Session expired', code: 'refresh_missing' });
    return this.respond(req, res, await this.auth.refresh(token, ctxOf(req)));
  }

  @Post('logout')
  @HttpCode(200)
  @ApiZodBody(refreshSchema)
  async logout(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(zod(refreshSchema)) body: z.infer<typeof refreshSchema>,
  ) {
    const client = webClient(req);
    const token =
      body.refreshToken ??
      (client ? (req.cookies?.[cookieName(client)] as string | undefined) : undefined);
    await this.auth.logout(token);
    if (client) res.clearCookie(cookieName(client), { path: '/api/v1/auth' });
    return { status: 'ok' };
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @ApiZodBody(invitationAcceptSchema)
  @ApiZodResponse(loginResultSchema)
  async acceptInvitation(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(zod(invitationAcceptSchema)) body: z.infer<typeof invitationAcceptSchema>,
  ) {
    return this.respond(
      req,
      res,
      await this.auth.acceptInvitation(body.token, body.password, ctxOf(req)),
    );
  }

  @Post('password/forgot')
  @HttpCode(202)
  @ApiZodBody(forgotPasswordSchema)
  async forgot(@Body(zod(forgotPasswordSchema)) body: z.infer<typeof forgotPasswordSchema>) {
    await this.auth.forgotPassword(body.email);
    return { status: 'sent' };
  }

  @Post('password/reset')
  @HttpCode(200)
  @ApiZodBody(resetPasswordSchema)
  async reset(
    @Req() req: AuthedRequest,
    @Body(zod(resetPasswordSchema)) body: z.infer<typeof resetPasswordSchema>,
  ) {
    await this.auth.resetPassword(body.token, body.password, ctxOf(req));
    return { status: 'ok' };
  }
}

@Module({ controllers: [AuthController], providers: [AuthService], exports: [AuthService] })
export class AuthModule {}
