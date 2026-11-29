# 0008. SeaweedFS replaces MinIO for local object storage

- Status: accepted (approved by the project owner) · 2026-11-29

## Context

Section 6 names MinIO for local S3-compatible storage. The open-source MinIO project is archived: its
binaries return HTTP 410 and the `minio/minio` and `minio/mc` images no longer exist on Docker Hub, so the
spec's local setup (12.3) could not start.

## Decision

- Local development uses **SeaweedFS** (`chrislusf/seaweedfs:4.55`, Apache 2.0) in `infra/docker-compose.yml`.
  Its S3 API is mapped to host port 9000, so `S3_ENDPOINT` is unchanged. Credentials come from
  `infra/seaweedfs/s3.json` and are local-only. A `seaweedfs-init` service creates the private bucket.
  The file browser is on port 8888.
- Staging and production keep **Cellar** (Clever Cloud). The code only uses standard S3 calls.
- The S3 client sets `requestChecksumCalculation` / `responseChecksumValidation` to `WHEN_REQUIRED`.
  By default, recent AWS SDK versions sign a CRC32 of an empty body into presigned PUT URLs. SeaweedFS then
  rejects the browser upload with `BadDigest`, and Ceph-based stores such as Cellar are likely to do the same.
- The Compose Postgres host port is configurable (`POSTGRES_PORT`, default 5432) for machines that already
  run PostgreSQL locally.

## Consequences

`docker compose up` works again. Local bucket versioning (NF-04) is not configured in SeaweedFS. Versioning
matters in production, where it is enabled on the Cellar bucket.
