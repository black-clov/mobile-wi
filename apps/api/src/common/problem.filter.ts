import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/node';
import type { Request, Response } from 'express';

interface FieldError {
  field: string;
  message: string;
}

/** Every error leaves the API as RFC 9457 problem details: {type, title, status, detail, errors[]}. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal server error';
    let detail: string | undefined;
    let errors: FieldError[] | undefined;
    let code: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        title = body;
      } else {
        const b = body as Record<string, unknown>;
        title =
          (b.title as string) ?? (typeof b.message === 'string' ? b.message : exception.message);
        detail = b.detail as string | undefined;
        errors = b.errors as FieldError[] | undefined;
        code = b.code as string | undefined;
        if (Array.isArray(b.message))
          errors = b.message.map((m) => ({ field: '', message: String(m) }));
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        title = 'Already exists';
        const target = (exception.meta?.target as string[] | undefined)?.join(', ');
        detail = target ? `A record with the same ${target} already exists.` : undefined;
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        title = 'Not found';
      }
    }

    if (status === HttpStatus.TOO_MANY_REQUESTS && !code) {
      title = 'Too many attempts. Please wait a minute and try again.';
      code = 'rate_limited';
    }

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      Sentry.captureException(exception);
    }

    res
      .status(status)
      .type('application/problem+json')
      .json({
        type: code ? `https://wirky.test/problems/${code}` : 'about:blank',
        title,
        status,
        ...(detail ? { detail } : {}),
        ...(errors ? { errors } : {}),
        ...(code ? { code } : {}),
        instance: req.originalUrl,
      });
  }
}

/** Throws a problem with a stable machine-readable code. */
export function problem(
  status: number,
  code: string,
  title: string,
  detail?: string,
): HttpException {
  return new HttpException({ title, code, detail }, status);
}
