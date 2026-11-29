import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** The UI language of the caller: X-Locale header, else Accept-Language, else French. */
export const ReqLocale = createParamDecorator((_: unknown, ctx: ExecutionContext): 'fr' | 'en' => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const explicit = req.headers['x-locale'];
  if (explicit === 'en' || explicit === 'fr') return explicit;
  const accept = String(req.headers['accept-language'] ?? '').toLowerCase();
  return accept.startsWith('en') ? 'en' : 'fr';
});
