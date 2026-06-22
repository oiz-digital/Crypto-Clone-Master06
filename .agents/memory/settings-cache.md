---
name: Settings Cache Pattern
description: How runtime config changes without server restart are handled
---

## Rule
All app code reads exchange settings through `settingsCache` singleton (5s TTL).
Admin PATCH calls `settingsCache.invalidate()` — next request reloads from DB.

**Why:** All 12+ config sections (SMTP, matching engine, fees, risk, WS, API, security, etc.)
must apply without restart. Cache avoids N+1 DB reads per request.

**How to apply:**
- Add new runtime config as JSONB column in `exchange_settings`
- Expose getter on `settingsCache` class in `settings-cache.ts`
- Admin PATCH merges with existing JSON (deep merge one level), then `invalidate()`
- Engine checks settings via `settingsCache.getMatchingConfig()` etc. — never hardcoded defaults
