# Listening data: launch decision

Updated December 2, 2026.

## Decision

Sleeve accepts Spotify listening history archives and Exportify CSVs locally. An archive contains plays. A saved-library CSV describes collection membership, artists and dates added. The two datasets have separate views, so a playlist entry never counts as a listen. A working personal Last.fm key or a configured installation can also retrieve a public listening history by username.

On December 1 the hosted application's read key received HTTP 403 and Last.fm error 33 for `user.getInfo`, `user.getRecentTracks`, `user.getTopArtists` and `artist.getSimilar`. Last.fm said the key owner needs an active Pro subscription. Restoring that key is an operator task. Check these calls with the deployment's read configuration before announcing live sync. Local files, saved archives and the sample history work independently.

Spotify Account Data and Extended Streaming History files remain optional. They add earlier plays after Spotify prepares the download. The demo shows what a fuller record looks like while a new user's record grows.

Keep direct Spotify connection available as an advanced personal developer-app route, without marketing it as public one-click login. Spotify development apps have a five-user allowlist, and the Web API does not supply lifetime listening history.

## What the first visit must explain

1. Open a playlist, Liked Songs or saved albums with an Exportify CSV.
2. Last.fm can start recording future Spotify plays. The hosted read key is currently paused.
3. Explore the clearly labeled demo immediately if the new record is still empty.
4. Request a Spotify data file whenever the listener wants older plays. Account Data covers about a year; Extended Streaming History covers the account's lifetime and can take around 30 days to prepare.

The file is an enhancement, not a signup requirement.

## Combining listening sources

Adding files extends the record. If the profile already has saved plays, the import shows the incoming file dates alongside the saved dates before writing. Older plays, later plays, listening from other services and plays between two files stay available.

A Spotify export supplies the duration and skip details for a matching play. Sleeve pairs occurrences by artist, track and timestamp in chronological order. Extended Spotify timestamps mark the end of a play. Sleeve subtracts its recorded duration to compare the start with a Last.fm scrobble, allowing a minute for timing differences. Spotify recent plays use end timestamps. Each match consumes one occurrence from each source. A different title, a different artist or a timestamp outside the matching window remains a separate play.

Repeated imports of the same export rows are ignored. When basic and extended files contain the same song ending in the same minute, the extended occurrence supplies its details. These rules use the events inside the files, so dates alone never overwrite a span of listening. Different recorded artist names or larger clock offsets can leave separate entries.

## ListenBrainz status

ListenBrainz is not part of the public onboarding, landing page, or comparison choice. Its extra MetaBrainz account and connection steps add complexity without solving the missing past-history problem. Existing ListenBrainz profiles, imports, and bookmarked links remain readable so saved user data is not broken. Do not pursue a MetaBrainz integration for launch. The earlier outreach draft was not sent.

## Verify before public launch

- Walk through Last.fm signup and Spotify connection with a genuinely new listener. Record each screen and the time until their first play appears in Sleeve.
- Check Sleeve with an empty Last.fm profile, one new play, and an established account with history.
- Import both Spotify Account Data and Extended Streaming History ZIPs and verify the dates and merged play counts.
- Check the start flow and demo on desktop and phone.

## Sources

- [Spotify quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)
- [Spotify recently played API](https://developer.spotify.com/documentation/web-api/reference/get-recently-played)
- [Spotify data package contents](https://support.spotify.com/us/article/understanding-your-data/)
