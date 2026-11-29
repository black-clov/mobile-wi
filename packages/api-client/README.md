# @wirky/api-client

Typed client for the WIRKY Connect API, generated from `openapi.json` (emitted by the NestJS app).

- Regenerate after any API change: `pnpm api:generate-client` (CI fails if the generated files differ).
- `createApiClient({ baseUrl, client: 'admin' | 'app', getAccessToken, refresh })` adds auth/locale headers and
  retries once after refreshing an expired access token.
- `unwrap(client.GET(...))` returns the data or throws `ApiError` carrying RFC 9457 problem details.
