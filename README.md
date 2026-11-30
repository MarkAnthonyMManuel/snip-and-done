# Snip & Done

Reusable canned responses with `{{placeholders}}`, tags, a universal signature and a Quick Email composer.
Next.js (Pages Router) + Supabase (auth + Postgres).

## Setup

```bash
cp .env.example .env.local   # fill in your Supabase URL + anon key
npm install
npm run dev
```

## Database (important)

Apply the SQL in `supabase/migrations/` in order, in the Supabase SQL Editor:

1. `001_fix_rls.sql` removes the open "Public Access" policies. **Without this, anyone with the public anon key can read, edit and delete all data.**
2. `002_indexes_and_usage_rpc.sql` adds the query index and an atomic usage counter (adjust the `note_id` type to match `notes.id`).
3. `003_owner_not_null.sql` makes `user_id` mandatory. Run only after checking no rows have a NULL owner.

After applying 001, verify with no login:
`curl "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/notes?select=id" -H "apikey: $ANON" -H "Authorization: Bearer $ANON"` must return `[]`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint (next/core-web-vitals) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests for `lib/snippets.js` (Vitest) |
| `node tests/e2e/smoke.cjs` | Browser smoke test against a mocked Supabase (see file header) |

## Layout

- `pages/index.js` app state and data access; `components/` UI pieces; `lib/snippets.js` pure logic (tested); `styles/globals.css` all styling and design tokens.
- Security headers and a production CSP are set in `next.config.js`.
