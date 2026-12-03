<p align="center">
  <a href="https://liner-c7u.pages.dev/">
    <img src="assets/sleeve-banner.svg" alt="Sleeve — your taste has a history. What changed. What stayed. What to play next." width="100%">
  </a>
</p>

<p align="center">
  <strong>Music stats. Free and open source.</strong><br>
  Revisit the albums you had on repeat, compare two listening years, or open the playlists and songs you saved.
</p>

<p align="center">
  <a href="https://liner-c7u.pages.dev/#/start"><strong>Try Sleeve →</strong></a>
  &nbsp; · &nbsp;
  <a href="https://liner-c7u.pages.dev/#/demo"><strong>Explore the demo</strong></a>
  &nbsp; · &nbsp;
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-F3EFE6?labelColor=242421" alt="MIT license"></a>
  <a href="https://github.com/owenawsong/liner/actions/workflows/check.yml"><img src="https://github.com/owenawsong/liner/actions/workflows/check.yml/badge.svg" alt="Release checks"></a>
</p>

## A listening history worth opening

**Sleeve gives you two ways to revisit your music.** A listening history shows what you played, when you played it, and which artists gained ground. A saved-library CSV shows what you collected and when you added it. Both open on your device.

You can try the [public release on Cloudflare Pages](https://liner-c7u.pages.dev/) without installing anything or creating a Sleeve account. To run the version in this checkout, follow the [local preview instructions](#run-it-yourself).

**Hosted Last.fm status, December 1, 2026.** Last.fm is declining the hosted application's read key pending a Pro subscription for its owner. You can explore the sample or import a Spotify history ZIP now. Existing locally saved histories remain readable.

### Take the sample for a spin

On the front page, switch between the top artists, albums and tracks for five sample years. Pick a month to find its most-played album, compare two years to see who gained or lost the biggest share of listening, or pick an artist and see which album kept coming on next. The albums and artwork are real. The sample listening history is generated.

Inside a library, search an artist, album or track by name, or pick an hour on the listening clock to see the songs behind it. Both views have links you can bookmark. Personal history stays in the browser where you imported it.

### Go deeper than a top ten

| Find out… | Follow it into… |
| --- | --- |
| **When an artist became your artist** | First plays, repeat months, peak listening and a detailed artist history. |
| **What changed—and what kept coming back** | Equal-period comparisons, rising artists, returns, lasting discoveries and genre history. |
| **What a year actually sounded like** | A year of listening with its leading records, a month index, album track lists for the selected period, and links back to those dates. |
| **What to play after your current rotation** | Find a record you kept playing right after a favorite artist, with the specific track and number of listening days. Discover also surfaces overlooked albums from your archive and checks outside suggestions when the catalogue is available. |
| **Where your listening habits take shape** | Listening clocks, repeat runs, breadth, concentration, audience reach and questions answered from your saved record. |

**Your music** shows your recent listening. **History** opens the calendar, listening eras, taste changes, charts, insights and listening clock. **Library** has artist, album and song rankings. **Discover** helps you find a record to revisit or try next.

## Bring your listening

1. **For saved music**, export Liked Songs, a playlist or saved albums with [Exportify](https://exportify.app/). Choose **Get started → Spotify saved music** and open the CSV. Explore additions by year, search tracks and filter by artist.
2. **For plays**, choose **Spotify listening history** and open the ZIP or JSON files from Spotify. Sleeve builds listening charts, monthly histories and comparisons from those plays.
3. **To return**, open your saved music or listening history from the home page in the same browser.

A new Last.fm account starts tracking future plays; it cannot retrieve earlier Spotify listening. A Spotify export is optional, and Sleeve reads its ZIP **inside your browser**. Direct Spotify is an advanced connection requiring your own developer app—it is not the main setup path. [Data source details](docs/DATA_ACCESS_DECISION.md).

## Your record, with useful context

- **Your history stays on your device.** Imports and preferences live in browser storage. Catalogue and artwork lookups contact their providers. Optional AI writing sends a compact derived summary, which can include a display name, through Sleeve's server to its provider. [Read the data policy](PRIVACY.md).
- **The statistics work with AI off.** Optional, automatically prepared liner notes put calculated findings into words. Disable writing in Settings before setup if you prefer. Hosted writing has a shared allowance and may be unavailable; exact findings remain usable.
- **Discover gives you a starting point.** Recommendations include a listening connection and a real album or catalogue track. Your saved shelf and feedback stay local, with JSON backup/import.
- **Community opinion is supporting context.** MusicBrainz scores appear where enough people have voted. Album of the Year and Rate Your Music are outbound searches, not imported rating feeds.
- **Missing data stays missing.** Tempo and key appear only for recordings with usable verified audio analysis, with coverage visible. The current historical dataset has limited newer-song coverage. Sleeve does not invent mood, energy or musical key from a listening log.
- **Make it yours.** Bold themes, counting controls, reversible exclusions, local profiles and an installable app shell. Saved listening can still be explored offline; fresh metadata and AI need a connection.

The frontend, analysis, recommendation engine, AI prompts and validators, Pages Functions and budget Worker are all included under **[MIT](LICENSE)**. Provider credentials, hosting-account configuration and personal listening data are excluded. There is no proprietary analyzer or paid tier in this release.

## Run it yourself

Use **Node.js 22 or 24**. To get the default release branch:

```sh
git clone https://github.com/owenawsong/liner.git
cd liner
```

From the checkout you want to preview, run:

```sh
npm ci
npm run preview
```

Open **http://127.0.0.1:5178**. Demo views and local Spotify-file analysis need no API keys. Restart the preview after source edits to rebuild its public snapshot.

<details>
<summary><strong>Live Last.fm, local AI and Windows development</strong></summary>

For live Last.fm, add your own read key in Settings or supply `LASTFM_API_KEY` to the build. It is public browser configuration, not a private inference token.

On Windows, `scripts/dev.ps1` stages public files separately and loads optional private Function bindings. Copy [.dev.vars.example](.dev.vars.example) to `%USERPROFILE%\.sleeve\dev\.dev.vars`, add an optional `OPENROUTER_API_KEY`, then run:

```powershell
.\scripts\dev.ps1
```

Restart after changing credentials or source. NVIDIA is an optional local-development fallback; public requests use OpenRouter. See [AI configuration and limits](docs/AI_LAUNCH.md).

Serve the generated public build, not the checkout. Keep provider credentials outside public assets and Git.

</details>

### Host your own copy on Cloudflare

`npm run build` creates **`dist/`**, the public frontend. Cloudflare Pages serves it and builds `functions/` separately. Statistics and demo views work without AI credentials; hosted AI also needs the separate shared-budget Worker and an encrypted provider secret.

Follow the **[Cloudflare deployment guide](docs/DEPLOYMENT.md)** for build settings, optional Last.fm configuration, Function secrets and the budget binding. Using the [existing hosted website](https://liner-c7u.pages.dev/) requires none of that setup.

## Help shape Sleeve

Found a confusing chart, a bad recommendation, or a missing piece of your listening record? **[Open an issue](https://github.com/owenawsong/liner/issues/new/choose).** Include the action, what you expected and what happened; leave out raw archives and credentials.

Design, accessibility, import reliability, catalogue matching and clearer findings are especially welcome. **[Contributor guide](CONTRIBUTING.md)** · **[Feature & architecture reference](docs/FEATURES.md)** · **[Changelog](CHANGELOG.md)** · **[Security reporting](SECURITY.md)** · **[Third-party notices](THIRD_PARTY_NOTICES.md)**

The source repository and Cloudflare project retain the historical name `liner`; the app is **Sleeve**. Existing routes and saved records keep working.
