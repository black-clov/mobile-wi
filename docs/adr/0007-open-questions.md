# 0007. Open technical questions for WIRKY

- Status: proposed · 2026-11-29

1. ~~MinIO is archived~~ — resolved by ADR 0008 (SeaweedFS for local development).
2. **ClamAV** needs ~1.5 GB RAM; on Clever Cloud it must run as its own service (Docker app) reachable from the worker.
3. **Email templates** (B10) are code in `packages/emails`, previewed read-only in the back-office. Editable
   templates would need a storage model; confirm whether HR must edit them.
