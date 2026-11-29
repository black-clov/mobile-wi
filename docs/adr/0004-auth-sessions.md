# 0004. Sessions, refresh cookies and TOTP enrolment

- Status: accepted · 2026-11-29

## Decision

- Access token (15 min) is kept in memory only by both web apps.
- Web clients send `X-Client: admin|app`; the refresh token is then set as an httpOnly, SameSite=Lax cookie
  (`wirky_rt_admin` / `wirky_rt_app`, path `/api/v1/auth`) and never returned in the body. Native clients get it
  in the body and keep it in SecureStore. Separate cookie names because cookies ignore ports on localhost.
- Rotation with reuse detection: every login starts a token family; presenting a rotated token revokes the family.
- Staff without TOTP are enrolled on their first password login (`2fa_setup` returns an otpauth URL);
  TOTP is enabled after the first valid code. Super admins can reset a user's 2FA.
- Email one-time code login (AU-02) is `/auth/login-code/{request,verify}` (not listed in the section 9 table).
- Auth rate limit is `AUTH_RATE_LIMIT_PER_MIN` (default 10, per spec); only automated test stacks raise it.

## Consequences

XSS cannot read refresh tokens on the web. A stolen refresh token is detected at its first reuse.
