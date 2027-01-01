# Clubhouse Match Play

Pod round-robin plus knockout golf match play, built from the v1 requirements specification (match play first).
Next.js, TypeScript and PostgreSQL.

## Put it online (Vercel + Neon)

1. Create a Postgres database at neon.tech. Copy the **pooled** connection string.
2. Open Neon's SQL editor, paste the whole of `lib/schema.sql` and run it.
3. Put this folder in a private GitHub repository.
4. At vercel.com, import the repository. Add two environment variables: `DATABASE_URL` (from step 1) and
   `SETUP_KEY` (any long random text). Deploy.
5. Visit `https://<your-app>/setup`, enter the setup key and create the Super Admin.

Choose a database region close to the club and set the Vercel function region to match.
Check both providers' current plan terms and backup options before a real event.

## Upgrading a database from the first version

Run `lib/upgrade-tees.sql` in Neon's SQL editor **before** uploading the new code.

For per-match handicap and tee confirmation, also run `lib/upgrade-match-entries.sql` before uploading.

For separate score entry by both players, also run `lib/upgrade-score-authors.sql` before uploading.

For per-player default tees, also run `lib/upgrade-player-tee.sql` before uploading.

## Run it on your computer

Needs Node 22+ and PostgreSQL.

    npm install
    cp .env.example .env.local        # fill it in
    DATABASE_URL=... npm run db:migrate
    npm run dev                       # http://localhost:3000
    npm test                          # scoring rules

## Running a tournament

1. **Courses**: add pars and stroke indexes, then tee sets (colour, gender, rating, slope, optional yards).
2. **Tournaments**: create one, then set tee restrictions and stage date windows on Overview.
3. **Players**: paste the roster. Passwords are shown once, so copy them then. Mark handicaps verified.
4. **Staff**: create desk accounts and choose their permissions.
5. **Pods**: draw or assign, then create fixtures.
6. Share the player link from Overview. Players pick their name, set match dates and enter scores.
7. **Verify** results, then **Knockout**: create the draft draw, adjust seeding, lock it.
8. When the final is verified, close the tournament and download the CSV exports.

## Rules as implemented (please confirm)

- Before each match both players confirm their handicap index and tee; staff can do it for them.
  Both can be changed until the first score, which fixes the strokes. A changed index is saved to the
  player and marked unverified.
- Each tournament names a default men's and women's tee. A player can always use their default;
  restrictions apply to the other tees.
- Each score is saved separately. Changing what someone else entered asks for confirmation first.
- The organiser or staff can give one player a different default tee on the Players tab.
- Withdrawing a player (Players tab): before play begins they are removed from the fixtures; afterwards
  their unfinished matches become walkovers, completed results stand, and they cannot qualify.
- A tee's age and index limits can require ALL or ANY. Gender always applies. Age is taken on the
  tournament start date.

- Course handicap = index x slope / 113 + (course rating - par), then x allowance, rounded once (.5 up).
  On a 9-hole course the index is halved and the tee's 9-hole rating and slope are used.
- Net strokes are the difference in playing handicaps, given by stroke index. They are frozen when
  the first hole of a match is entered.
- Pod ties: points, head-to-head, holes margin, holes won, countback, then the organiser's playoff order.
- Countback: net holes won over the last 9, 6, 3 and 1 holes across a player's pod matches.
- A walkover, forfeit or concession scores match points but no holes.
- Knockout seeding: pod winners first, then runners-up, ordered by points and holes margin per match.
  Byes go to the top seeds. Same-pod first-round meetings are avoided where possible.

## Not built yet

- Stroke play, Stableford, Peoria, System 36 and Callaway formats.
- Net prize eligibility: handicap verification is recorded and shown, but does not exclude anyone.
- Handicap cut-offs only block entry (no Gross Only or Display Only option, no per-pod cut-offs).
- QR or printed login slips, opponent confirmation of results, hole yardages.
- Editing a saved course's pars or stroke indexes, and configurable rounding.
- Offline: scores entered on an already-open card are queued and sent later. The app cannot
  open a new page without signal.
