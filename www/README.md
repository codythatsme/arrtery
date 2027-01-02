# arrtery website

Run `./dev www --help` from the repository root. The site builds independently with Node 22.18+, Git, tar and Clang 16+. Use `./dev setup www` after changing the npm lockfile.

## Assets

- [site.css](site.css) and [request.js](public/scripts/request.js) use the same 1440-unit canvas for the shelf and the file animation. Edit titles in [catalogue.js](public/scripts/catalogue.js). Numbers index the [app poster sheet](../ui/app/design/intro/media/posters.webp). Individual thumbnails in [covers](public/art/covers) are from [MetaHub](https://images.metahub.space/poster/small/tt11280740/img), keyed by IMDb ID, except [True Detective](https://static.tvmaze.com/uploads/images/medium_portrait/13/34831.jpg).
- The projector engraving was generated with ImageGen. The settings illustration uses the [Radarr](https://raw.githubusercontent.com/Radarr/Radarr/develop/Logo/256.png), [Sonarr](https://raw.githubusercontent.com/Sonarr/Sonarr/develop/Logo/256.png) and [Prowlarr](https://prowlarr.com/logo/128.png) logos. The build serves all artwork locally.
- The Overview screenshot comes directly from the [README overview](../assets/screens/home.png). The other tour images live in [assets](assets/). Capture the app in dark mode at 1440 × 990 and 390 × 844 with the same film and TV posters. Use sample accounts and activity. The standard `./dev ui` fixtures use illustrated covers.
- After changing the hero, run `./dev www check`, copy `out/www/share.png` to `www/assets/share.png` for the 1200 × 630 social card, then rebuild.
- [Benchmark instructions](benchmarks/README.md) cover how to collect new measurements.
- The three Latin WOFF2 files are from Fontsource. Their SIL Open Font Licences are alongside them. [blood-tap.js](vendor/blood-tap.js) is the unmodified runtime from the Blood Web commit in the lockfile. Ship its [MIT licence](public/blood-web-LICENSE.txt) and update them together when changing that pin.

## Publish

The [publishing workflow](../.github/workflows/www.yml) deploys the tested build from `main` to the `arrtery-www` Worker. Set `ARRTERY_WWW_DOMAIN=arrtery.app` to check production URLs locally.

The [infrastructure stacks](../infra/README.md) manage the Worker, its custom domain and the `www-production` GitHub environment. Only the `main` branch can deploy to that environment. The environment holds two values.

| Name | Kind | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Account that owns the Worker |
| `CLOUDFLARE_API_TOKEN` | Secret | Individual Workers Editor scoped to `arrtery-www` |
