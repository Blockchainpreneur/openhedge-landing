# OpenHedge

[OpenHedge](https://openhedge.xyz/) develops onchain finance agents that follow specialist fund positions. This repository preserves an earlier standalone version of the landing page.

For the current product, visit the [official website](https://openhedge.xyz/), read [about OpenHedge](https://openhedge.xyz/about/), or explore the [protocol documentation](https://openhedge.xyz/docs/).

This repository contains the landing HTML, CSS, JavaScript, fonts, brand assets and tests. The application and backend are maintained separately. The main call to action links to https://app.openhedge.xyz/.

## Local preview

From the repository root, run:

```sh
python3 -m http.server 8080 --directory dist
```

Open http://localhost:8080. Edit the files in `dist/` directly; this is a static site with no build step or dependency installation required.

## Validation

Requires Node.js with the built-in test runner:

```sh
npm test
npm run check
```

To regenerate the reference performance markup after updating its data:

```sh
npm run render:performance
```

## Hosting

Serve `dist/` as the website root. The `cuenta`, `historial` and `referir` paths are legacy redirects to landing sections, not application pages.

The performance archive is a retrospective reference simulation, not live OpenHedge returns or a forecast. Agent configuration on this page is an interactive preview and does not move funds or execute trades.
