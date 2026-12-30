# The Voice of the Dunes

A short browser game. Knock on the sand, plant the thumper, wait.

```
npm install
npm run dev      # http://localhost:5173
npm run phone    # over https on your network, for trying it on a phone
npm run deploy   # build and put it online, on Cloudflare (`npx wrangler login` once before)
npm run build    # into dist/, any static host will do
```

Link previews need a full address for their image. It is https://voiceofthedunes.art unless Vercel or `SITE_URL=https://your.site npm run build` says otherwise.

- Every name the player sees is in `src/names.ts`, every number worth tuning in `src/config.ts`.
- A round is a small state machine in `src/game/round.ts`; picture, camera and sound all read from it.
- `public/eruption.mp4` (browsers that cannot draw the game) and `public/preview.jpg` (link previews) are recorded from the game.
- Visits and rounds are counted with PostHog, without cookies and only on the live address: `src/stats/`.
- Sources and licences: `CREDITS.md`.
