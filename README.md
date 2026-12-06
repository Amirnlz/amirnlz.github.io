# amirnlz.github.io

Personal site of Amir. Live at <https://amirnlz.github.io/>.

A single static page: a pixel-art construction site where a small crew builds a brick wall. The sky follows the visitor's local time, so the scene is bright by day and floodlit at night. Contact details are on the page.

## Highlights

- No framework, no bundler, no runtime dependencies. Plain HTML, CSS and JavaScript.
- Fonts are self-hosted (WOFF2, Latin subset) and preloaded. There are no third-party requests.
- Strict Content Security Policy: scripts, styles, fonts and images from this origin only.
- Accessible: semantic landmarks, skip link, text alternative for the canvas, visible focus, reduced-motion support (shows one still frame).
- SEO basics: canonical URL, Open Graph and Twitter cards, JSON-LD, `robots.txt`, `sitemap.xml`, custom `404.html`.

## Performance

The canvas scene draws from cached layers: the sky, hills, ground, props and night lighting are rendered once per minute, finished wall rows are kept in their own layer, and people are pre-rendered sprites. A frame is a few dozen draw calls. Rendering pauses when the canvas is off screen or the tab is hidden.

Measured locally in headless Chromium over a 6 second window (script time, lower is better):

| Version                                  | Script time | Main-thread tasks | Third-party requests |
| ---------------------------------------- | ----------- | ----------------- | -------------------- |
| Before (inline page, Google Fonts)       | 96.5 ms     | 333 ms            | 1 stylesheet + fonts |
| After (cached layers, self-hosted fonts) | 51.9 ms     | 186 ms            | 0                    |

Lighthouse (local, desktop defaults): Performance 100, Accessibility 100, Best Practices 100, SEO 100. First and largest contentful paint 0.8 s, total blocking time 0 ms, layout shift 0, 58 KiB total transfer.

CI enforces a Lighthouse budget (see `lighthouserc.json`).

## Project layout

```
.
├── index.html            Main page
├── 404.html              Not-found page
├── assets/
│   ├── css/styles.css
│   ├── js/scene.js       Canvas scene and day/night cycle
│   ├── js/contact.js     Copy-email button
│   ├── fonts/            Press Start 2P and VT323 (OFL licensed)
│   └── img/              Favicon, touch icon, social card
├── robots.txt
├── sitemap.xml
└── .github/              CI workflow and Dependabot config
```

## Develop

Requires Node 20 or newer for the checks. The site itself needs no build step.

```bash
git clone git@github.com:Amirnlz/amirnlz.github.io.git
cd amirnlz.github.io
npm ci
npm start            # serves http://localhost:8080
npm run check        # Prettier, HTML validation, ESLint
npm run format       # fix formatting
```

Preview a time of day with a query parameter, for example `http://localhost:8080/?hour=21.5`.

## Deploy

GitHub Pages serves the repository root from the default branch. Merging a pull request deploys it. No build is involved.

## Credits and licenses

Code: MIT, see `LICENSE`. Fonts: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) and [VT323](https://fonts.google.com/specimen/VT323), SIL Open Font License 1.1, license texts in `assets/fonts/`.
