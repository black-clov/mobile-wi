# 0002. Pin the latest release of well-known major versions

- Status: accepted · 2026-11-29

## Context

Section 6 asks for "latest stable" tools. At project start several tools had just shipped new majors
(NestJS 12, Prisma 7, TypeScript 7, Vitest 5, Expo SDK 58, Next.js 16) with breaking API changes.

## Decision

Use the latest release within the previous, well-documented majors: NestJS 11, Prisma 6.19, TypeScript 5.9,
Vitest 3.2, Expo SDK 54 (React Native 0.81, React 19.1), Next.js 15.5, Zod 4, pnpm 10, Node 24 (Active LTS).
All versions are pinned exactly.

## Consequences

Stable, well-known APIs for Release 1. Upgrading majors (notably Expo SDK before the R3 native release and
Prisma 7's driver-adapter config) is a planned maintenance task, one PR per tool.
