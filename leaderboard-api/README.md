# Leaderboard API

The web version's leaderboard: one Netlify function (`netlify/functions/lb.mjs`) on the
`typecrossfire` Netlify project, storing one row per player in Netlify Blobs.

- `GET /api/lb` lists everyone's bests.
- `POST /api/lb` saves your bests. Rows are protected by a secret key kept in your browser.
- `DELETE /api/lb` removes your row ("Hide me" in the game).

Daily scores are never taken from the phone: the game sends the run (each word's squares and
time, plus each junk drip) and `lib/replay.mjs` replays it on the same seeded board.
`lib/core.mjs` is the game's own board code, copied out of the game by `build-core.py`.
Run `python3 build-core.py path/to/game.html` again whenever the game's rules change.
