# arrtery website

[Blood Web](https://github.com/anomalyco/blood-web) renders the home page and 404 page to static HTML. The only client script is its copy action. The tour, screenshot dialogs, benchmark selector and FAQ use native HTML and CSS. The site serves its own screenshots, fonts and benchmark files.

## Work locally

From the repository root, run

```sh
./dev www
./dev www serve
```

The build needs Python 3.11+, Git and Clang 16+ on Linux x86-64, Linux ARM64 or an Apple silicon Mac. It fetches the compiler pinned in [workspace.blood](workspace.blood) and the packages in [package.lock](package.lock). The app has its own Blood workspace. Building just the site needs neither the app build nor Node.

`./dev www serve` also needs Node 22.18+ and serves the local Cloudflare Worker on [localhost:4750](http://localhost:4750). It uses the repository’s pinned npm and installs the website packages on first use. Run `./dev setup www` after changing the package lock. To rebuild after editing a page, run `./dev www` and refresh.

`./dev www check` checks TypeScript, builds the site, tests it in the repository’s pinned Chromium and exercises a full Alchemy release against a local simulation of the Cloudflare API. It needs no credentials. It covers the controls with and without JavaScript, accessibility, responsive layouts, the 404 and the chart numbers and widths. Screenshots land in `out/www/`. To exercise the running local Worker as well, run `cd www && node test.mjs http://127.0.0.1:4750`. The website check is part of `./dev verify`.

## Edit the site

- [builder/main.blood](builder/main.blood) sets up the pages, assets and metadata. [tour.blood](builder/tour.blood) renders the opening and the four views. [content.blood](builder/content.blood) contains the job comparison, FAQ and beta instructions. Change the layout in [site.css](site.css).
- The opening screenshot comes directly from the [README overview](../assets/screens/home.png). The other tour images live in [assets](assets/). Capture the app in dark mode at 1440 × 990 and 390 × 844 with the same film and TV posters. Use sample accounts and activity. The standard `./dev ui` fixtures use illustrated covers.
- After changing the opening image, run `./dev www check`, copy `out/www/share.png` to `www/assets/share.png` for the 1200 × 630 social card, then rebuild.
- [Benchmark instructions](benchmarks/README.md) explain how to collect the measurements. [measurements.blood](builder/measurements.blood) computes the medians at build time. [benchmarks.blood](builder/benchmarks.blood) renders them. The public JSON and ZIP come from the same inputs.
- The three Latin WOFF2 files are from Fontsource. Their SIL Open Font Licences are alongside them. [blood-tap.js](vendor/blood-tap.js) is the unmodified runtime from the Blood Web commit in the lockfile. Ship its [MIT licence](public/blood-web-LICENSE.txt) and update them together when changing that pin.

## Publish

[Publish arrtery.app](../.github/workflows/www.yml) runs the website check on every pull request to `main`. A pull request never receives publishing credentials. A push to `main` that changes the site, shared artwork, build tools or this workflow builds and tests the site again. The same workflow can be started by hand from `main` to republish it.

The build sets `ARRTERY_WWW_DOMAIN=arrtery.app` for the canonical URL, social card, robots file and sitemap. Leave it unset locally to omit the production URLs. Cloudflare serves the files and headers built by Blood Web, including a custom 404 page.

The deploy job downloads the tested files into `www/dist/` and runs [Alchemy](alchemy.run.ts). Each release uploads a new static asset version to the existing `arrtery-www` Worker, sends it all traffic and checks the live homepage and a missing URL against the artifact. The job needs no deployment state or credentials for DNS or GitHub administration.

The maintainer provisions the Worker, its custom domain and the `www-production` GitHub environment separately. Only the `main` branch can deploy to that environment. The environment holds two values.

| Name | Kind | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Account that owns the Worker |
| `CLOUDFLARE_API_TOKEN` | Secret | Individual Workers Editor scoped to `arrtery-www` |

Only the publishing step receives the token. To recover from a bad release, revert the change through a pull request. Merging it publishes a fresh version.
