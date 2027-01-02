# Shared Sorrow

An unofficial adult fan-made Reigns story set in Priestella. Four campaigns, 268 cards, 18 endings, and 26 deaths. The deck uses 51 tarot portraits and 99 audio clips, including Japanese VOICEVOX lines.

No affiliation with the creators of Re:Zero.

## Assets

This repository includes the game assets. You do not need a separate download.

- `public/cards/*.jpg` — tarot portraits, including the 17 dedicated Priestella faces
- `public/audio/*.mp3` — voice clips, sound effects, and the original loop sting
- `public/fonts/` — self-hosted WOFF2 fonts and `fonts.css`
- `public/icons/` — PWA icons
- `public/manifest.webmanifest`, `public/sw.js`, `public/story.json`

## Run

```bash
npm install
npm run dev
npm run build
npm run verify
npm test
npm run sim
```

`npm run preview` serves the production build locally. Progress stays in this browser. The production build can install as an offline app.

## Static hosting

`npm run build` writes a static site to `dist/`. Vite uses a relative base path (`base: './'`), so the same build works at a domain root or from a subpath such as `/Re-zero/`. For GitHub Pages, publish the contents of `dist/`.

## Credits

- Japanese voice lines were generated with VOICEVOX. Follow the VOICEVOX terms for each speaker credit when redistributing those clips.
- Sound effects include original synthesized clips made for this project. The Return-by-Death loop sting is an original effect: a stopped heartbeat, a reversed chime, and a rewinding tick. It is not taken from the anime soundtrack.
- Card art is fan art made for this unofficial project. Character names and the world of Lugunica belong to their respective rights holders.
- Shared Sorrow is an unofficial adult fan project. It is not affiliated with, endorsed by, or sponsored by the creators of Re:Zero − Starting Life in Another World.
