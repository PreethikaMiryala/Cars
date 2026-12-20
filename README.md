# Rotunda — Arvane Showroom, in Dots

An interactive 3D car showroom: a pale round hall with eight arches, a coral halo lamp over a turning platform, and three
cars of the made-up marque Arvane (the Halvard, the Sella and the Sella R). Built with Vite, React 19, TypeScript (strict)
and three.js 0.187. Plain CSS, no other runtime dependencies.

## Run

```bash
npm install
npm run dev              # development server
npm run build            # type-check and production build
npm run preview          # serve the production build
npm run lint
```

## Layout

- `src/App.tsx`: the page (loader, header, model panel, controls, car switcher, menu with credits)
- `src/content.ts`: the cars, paints, specs, toggles and the credits
- `src/showroom/`: the 3D hall (`hall.ts`), the cars (`cars.ts`), the renderer, camera moves and interface (`showroom.ts`), and helpers (`util.ts`)
- `public/models`, `public/env`, `public/fonts`: the three cars, the studio HDRI and the font

## Credits

The 3D models are Creative Commons works by other authors, cleaned of maker badges and renamed for this page:

- Halvard: "Porche 918 Spyder 2014" by fritgfs (https://sketchfab.com/fritgfs), CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Source: https://sketchfab.com/3d-models/porche-918-spyder-2014-33ec8529a3e84cf1a3284a769221cc41
- Sella: "2020_porsche_718_spyder" by 007 (https://sketchfab.com/tangwang920), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: https://sketchfab.com/3d-models/2020-porsche-718-spyder-433c9de37b8a46e18fccfa1c90b5ac27
- Sella R: "2024 Porsche 718 Spyder RS" by 007 (https://sketchfab.com/tangwang920), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: https://sketchfab.com/3d-models/2024-porsche-718-spyder-rs-a87857f4099642ea870d955c2c2d19e8

Studio HDRI: Poly Haven, CC0. Font: Host Grotesk, SIL Open Font License (public/fonts/OFL-HostGrotesk.txt).

The changes made to the models, and the full credits, are in `CREDITS.md` and in the page under Menu → Credits.
"Arvane", "Halvard" and "Sella" are made-up names for this design concept; there is no affiliation with or endorsement by any car maker.
