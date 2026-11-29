import {
  CallHandler,
  ExecutionContext,
  Global,
  Injectable,
  Logger,
  Module,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ActorType, Prisma } from '@prisma/client';
import { concatMap, Observable } from 'rxjs';
import type { AuthedRequest } from './auth';
import { PrismaService } from './prisma.service';

export interface AuditEntry {
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  requestId?: string | null;
}

const SENSITIVE = /password|token|secret|totp|hash|iban|rib|code/i;

/** Removes secrets and personal free text before storing JSON snapshots in the audit log. */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || depth > 4) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    await tx.auditLog.create({
      data: {
        actorType: entry.actorType,
        actorId: entry.actorId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        before: (redact(entry.before) ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (redact(entry.after) ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: entry.ip ?? null,
        requestId: entry.requestId ?? null,
      },
    });
  }

  /** Logs from an HTTP request context. Never throws (audit failures are logged, not surfaced). */
  async fromRequest(
    req: AuthedRequest,
    entry: Omit<AuditEntry, 'actorType' | 'actorId' | 'ip' | 'requestId'> & {
      actorType?: ActorType;
    },
  ): Promise<void> {
    try {
      await this.log({
        actorType: entry.actorType ?? (req.user ? 'user' : 'client'),
        actorId: req.user?.userId ?? null,
        ip: req.ip ?? null,
        requestId: req.requestId ?? null,
        ...entry,
      });
    } catch (err) {
      this.logger.error(`Audit write failed: ${(err as Error).message}`);
    }
  }
}

const AUDIT_ENTITY = 'auditEntity';
const SKIP_AUDIT = 'skipAudit';

/** Names the entity used by the automatic audit entry for this controller/handler. */
export const AuditEntity = (entity: string) => SetMetadata(AUDIT_ENTITY, entity);
/** The handler writes its own, richer audit entry (with before/after). */
export const SkipAutoAudit = () => SetMetadata(SKIP_AUDIT, true);

/**
 * "Every mutating call writes an AuditLog entry" (section 9).
 * Handlers that need before/after snapshots log themselves and use @SkipAutoAudit().
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly audit: AuditService,
    private readonly reflector: Reflector,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (!mutating || this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT, targets))
      return next.handle();

    const entity = this.reflector.getAllAndOverride<string>(AUDIT_ENTITY, targets) ?? 'unknown';
    const routePath = (req.route as { path?: string } | undefined)?.path ?? req.path;
    // The entry is written before the response is sent, so a successful call is always audited.
    return next.handle().pipe(
      concatMap(async (result) => {
        const id =
          (req.params?.id as string | undefined) ??
          ((result as { id?: string } | null)?.id as string | undefined) ??
          null;
        await this.audit.fromRequest(req, {
          action: `${req.method} ${routePath}`,
          entity,
          entityId: id,
          after: result,
        });
        return result;
      }),
    );
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
