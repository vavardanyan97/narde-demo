# Narde QA suite

Everything runs in GitHub Actions on every push (`.github/workflows/qa.yml`), and once a day against the live site.

| Part | What it checks | Run it |
|---|---|---|
| `unit/` | Long Narde rules (head rule, six-block rule, both dice, bearing off) and that every copy of the rules (game, online, lessons, Engine v3) agrees over 120 random games; backgammon rules (bar, hits, bear-off, gammon/backgammon); no secrets in the repo | `npm run test:unit` |
| `e2e/` | Every screen at phone and computer size, with the database mocked: sign-in, guest mode, home, both games by real taps, scoring (mars, gammon, backgammon), resign, review, lessons, profile, online lobby and a move, XSS in names, security headers and CSP | `npx playwright test` |
| `sql/` | The SQL files in `supabase/` on a throwaway Postgres that looks like the live database: players can't change their own rating or history, outsiders can't read players, matches or invite codes, the rating functions still work | `sql/run.sh` (needs Postgres) |
| `live/` | The deployed site as a guest: pages load without errors, both games playable, the pinned supabase-js still matches its integrity hash | `npm run test:live` |

Setup: `cd tests && npm install && npx playwright install chromium`.
The tests never touch the real database: Supabase is mocked in `helpers/mock.js`.

## Languages

The pages are written in English; `i18n.js` puts `i18n/<code>.js` over them. A new or changed phrase needs
a line in every language file: `e2e/languages.spec.js` lists any phrase left in English, and
`unit/languages.test.js` checks that all files have the same phrases. The starting language comes from the
device's time zone, so the tests run in UTC (English) unless they say otherwise.

## Sounds

The files in `sounds/` are real recordings (see `sounds/CREDITS.txt`); `sound.js` plays them. After replacing
a file, raise `V` in `sound.js`, and for a dice throw also set the moment of its last knock in `LAST`.

## Counting and the owner's page

`track.js` counts how far people get and `stats.html` shows it to accounts in `site_owners`
(`supabase/insights_and_days.sql`). Browsers driven by tests are never counted unless a test sets
`track_test` in localStorage.
