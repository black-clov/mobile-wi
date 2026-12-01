# 0013. Dependency audit: upgrades and two accepted exceptions

- Status: accepted (approved by the project owner) · 2026-12-01

## Context

The CI step `pnpm audit --prod --audit-level high` failed with 6 critical and 49 high advisories, among them
remote code execution fixes in Next.js 15.5.

## Decision

- Upgrade the direct dependencies to their patched versions within the same major where possible (Next.js 15.5.29,
  zod 4.6, NestJS 11.2, Prisma 6.19.3, AWS SDK 3.1181) and to new majors where no patch exists (nodemailer 10,
  bull-board 9). Vulnerable transitive packages are forced to patched versions with `pnpm.overrides`.
- Two advisories are **ignored** in `pnpm.auditConfig.ignoreGhsas`:
  - `GHSA-5p2g-fcmc-qvqq` and `GHSA-w3rx-r6r6-pgpr` (image-size ≤ 2.0.2, denial of service on crafted images).
  - image-size 1.x is used only by Metro (the mobile bundler) at build time, on images committed to this
    repository. It is never shipped in the app, the API or the back-office, and never reads user files.
    The patched version (2.0.3) changes its API and breaks Metro.
- Remove the exception as soon as Expo/Metro depends on a patched image-size; review it at each Expo upgrade.

## Consequences

The audit gate stays strict for everything else. Any new high or critical advisory fails CI again.
