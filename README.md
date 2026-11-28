# Maggie GTM

Autonomous GTM system for [Magni](https://magnihq.com). Cold email, LinkedIn outreach, personalized video, and meeting booking.

## Setup

### Prerequisites

- Node.js 20+
- A Supabase **development** project (free tier)
- Google Cloud OAuth credentials
- `gitleaks` installed (`winget install gitleaks`)

### 1. Clone and install

```bash
git clone https://github.com/sudoBaymax/Maggie-GTM.git
cd Maggie-GTM
npm install
```

### 2. Set up git hooks

```bash
git config core.hooksPath .githooks
```

This enables the pre-commit secret scanner. Every commit is checked for leaked secrets.

### 3. Configure environment

```bash
cp .env.example .env
```

Fill in your **development** values. `.env` is always dev, never production.

Production values live only in Netlify's environment variables dashboard.

### 4. Run migrations (dev only)

```bash
npm run migrate:dev
```

This applies all migrations to your dev database. The guard in `prisma7.config.ts` will block this command if `.env` points to production.

### 5. Start the dev server

```bash
npm run dev
```

Open http://localhost:3000.

## Database safety

A guard in `prisma7.config.ts` runs before every Prisma command:

- **Dev database** (matching the allowlisted project ref): all commands allowed.
- **Any other database**: blocked by default. Only `migrate deploy` and `migrate status` are allowed, and only with `ALLOW_PROD_MIGRATE=1` set.
- **`migrate dev`, `db push`, `migrate reset`**: never allowed on non-dev databases, even with the flag.
- **`generate`, `validate`, `format`, `version`**: always allowed (they don't connect to the database).

### Production migrations

Production migrations are manual, run by the deployer (not by CI yet):

```bash
# 1. Use read -s to avoid shell history:
read -s PROD_URL
# (paste the production connection string, press Enter)

# 2. Run migrate deploy:
ALLOW_PROD_MIGRATE=1 DIRECT_URL="$PROD_URL" DATABASE_URL="$PROD_URL" npx prisma migrate deploy

# 3. Verify:
ALLOW_PROD_MIGRATE=1 DIRECT_URL="$PROD_URL" DATABASE_URL="$PROD_URL" npx prisma migrate status

# 4. Clear the variable:
unset PROD_URL
```

Never store production connection strings in a file. Never type them inline (they end up in shell history).

### Secret rotation

If a secret is compromised:

1. Rotate it at the provider.
2. Update `.env` (dev) and Netlify (production).
3. If it's the Google OAuth secret: also revoke Maggie's access in your Google Account (Security > Third-party connections), then sign in again.
4. If it's the database password: also update Netlify and redeploy immediately.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run migrate:dev` | Apply migrations to dev database |
| `npm run migrate:status` | Check migration status |
| `npm run db:studio` | Open Prisma Studio (dev only) |

## Branch rules

- All work on branches (`feat/`, `fix/`, `chore/`).
- PRs required to merge to `master`.
- No force pushes to `master`.
- See `CLAUDE.md` for the full engineering handbook.
