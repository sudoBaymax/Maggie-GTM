# 001: Token encryption at rest

## Context

OAuth tokens, API keys, and MFA secrets are stored in plaintext in the database. A database compromise (leaked password, SQL injection, backup theft) exposes every user's Gmail inbox and all connected service credentials.

## Decision

Encrypt all sensitive columns with AES-256-GCM using a per-environment key, with associated authenticated data (AAD) binding each value to its location.

## Rollout order

The oauthToken column must exist before the new code runs, and the code must be deployed before the migration script encrypts existing rows.

### Step 1: Rotate prod DB password
- Reset password in Supabase (production project)
- Update DATABASE_URL and DIRECT_URL in Netlify
- Redeploy and confirm live app connects

### Step 2: Generate encryption keys
- `openssl rand -base64 32` for production
- `openssl rand -base64 32` for development (different key)
- Prod key → Netlify env vars + password manager
- Dev key → .env

### Step 3: Back up production database
- `pg_dump` BEFORE any changes to production
- Run via `read -s`, stored outside repo and synced folders:
  ```
  read -s DB_URL
  pg_dump "$DB_URL" > ~/maggie-prod-backup-$(date +%Y%m%d).sql
  unset DB_URL
  ```
- Keep until step 8 passes. Delete after.

### Step 4: Run migrate deploy on production
- Adds the `oauthToken` column to `connectors`
- Run via `read -s` for the prod URL:
  ```
  read -s DB_URL
  ALLOW_PROD_MIGRATE=1 DIRECT_URL="$DB_URL" DATABASE_URL="$DB_URL" npx prisma migrate deploy
  unset DB_URL
  ```

### Step 5: Deploy code to Netlify
- Code can now read both plaintext and encrypted values (dual-read)
- New writes are encrypted
- Existing plaintext values still work

### Step 6: Run encryption migration script
- Encrypts all plaintext tokens in all 8 columns
- Moves config.refreshToken → oauthToken for existing connectors
- Run via `read -s` for both URL and key:
  ```
  read -s DB_URL
  read -s ENC_KEY
  CONFIRM_PROD=1 DATABASE_URL="$DB_URL" DIRECT_URL="$DB_URL" ENCRYPTION_KEY="$ENC_KEY" npx tsx scripts/encrypt-tokens.ts
  unset DB_URL ENC_KEY
  ```

### Step 7: Verify zero plaintext rows
- Run the zero-plaintext query against production
- All 8 columns must show count = 0

### Step 8: Confirm app works
- Sign in to Maggie
- Check that Gmail connection works
- Check that connectors page shows correct status

## Key loss recovery

| What breaks | Recovery |
|---|---|
| Gmail tokens | Re-sign-in with Google |
| Connector API keys | Re-enter on connectors page |
| MFA secrets | Admin runs `scripts/reset-mfa.ts` |

If the encryption key is lost, all encrypted values are unrecoverable. The rollback script (`scripts/decrypt-tokens.ts`) requires the key.

## Consequences

- Every read/write of sensitive columns goes through the Prisma extension
- `$queryRaw` bypasses encryption — must never touch encrypted columns
- `prismaBase` import is ESLint-restricted to prevent accidental plaintext writes
- Connector AAD uses `connectorType` (immutable) not `connectedById` (can change)
