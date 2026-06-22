# Zebvix Exchange

A full-featured crypto trading platform with enterprise-grade authentication, security, KYC, session management, and an admin panel.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run typecheck:libs` — rebuild lib declarations (run after schema changes)
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Required env: `SESSION_SECRET` — JWT signing secret

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 + Helmet + CORS
- DB: PostgreSQL + Drizzle ORM
- Email: Nodemailer (Hostinger SMTP, configured in admin settings)
- Build: esbuild (CJS bundle)
- Frontend: React + Vite + TypeScript

## Where things live

- `lib/db/src/schema/users.ts` — all user-related tables (users, sessions, devices, email_otp, mobile_otp, password_history, kyc, api_keys, login_history, security_events, notifications, refresh_tokens)
- `lib/db/src/schema/settings.ts` — exchange settings (SMTP config, password policy, OTP config, rate limits, session config), audit_logs
- `artifacts/api-server/src/routes/auth.ts` — auth routes (register, login, logout, refresh, OTP, email change, deactivate)
- `artifacts/api-server/src/routes/user.ts` — user routes (profile, security, sessions, devices, API keys, login history)
- `artifacts/api-server/src/routes/admin.ts` — admin routes (users, security management, settings, audit logs)
- `artifacts/api-server/src/routes/kyc.ts` — KYC routes (submit, review, admin approval)
- `artifacts/api-server/src/lib/auth.ts` — JWT, session, device tracking, risk engine, OTP generation
- `artifacts/api-server/src/lib/email.ts` — Nodemailer SMTP email service with HTML templates
- `artifacts/api-server/src/lib/password-policy.ts` — configurable password policy, password history

## Architecture decisions

- JWT is hand-rolled (HS256) using Node crypto — no external JWT library
- SMTP config stored in exchange_settings DB row (no env vars) — configurable via admin panel at runtime
- Password policy is DB-driven and cached 60s — admin can change without restart
- Devices are fingerprinted by browser+OS+platform hash — sessions link to devices
- Risk score is computed at login time and stored in login_history for audit
- All DB tables use UUID primary keys and support soft-delete or deactivation

## Product

Zebvix Exchange features:
- Full crypto trading (spot orders, order book, trades)
- Enterprise authentication: register, login, logout, refresh, email/mobile verification, forgot/reset password, change email
- OTP system: email OTP for 5 purposes (verification, login, withdrawal, security, email change)
- Session management: view active sessions, terminate individual or all sessions
- Device tracking: trusted devices, new device detection, device termination
- API key management: create/manage keys with permissions (read, trade, withdrawal) and IP whitelist
- KYC system: multi-step (personal info, address, documents) with admin review and approval
- Security center: security score, risk score, recent activity dashboard
- Admin panel: user management (lock/unlock/reset), security event monitoring, KYC admin review, configurable SMTP/password policy/OTP settings

## Gotchas

- After changing `lib/db/src/schema/*.ts`, run `pnpm run typecheck:libs` before running api-server typecheck
- SMTP must be configured in admin settings (`/api/v1/admin/settings` PATCH with `smtpConfig`) before emails send
- Password policy changes take up to 60s to propagate (in-memory cache)
- All DB tables need `pnpm --filter @workspace/db run push` after schema changes
- The `kycLevelEnum` in schema must match `kycLevel` column type — both are now proper enums

## User preferences

_Populate as you build._
