# NEEDL

NEEDL is a mobile web music player and record shelf. Open `public/index.html` for local file playback.

## Deploy on Netlify

1. Import this GitHub repository as a Netlify project. Netlify reads `netlify.toml` for the publish and Functions directories.
2. Create a MusicKit identifier and signing key in your Apple Developer account. [Apple developer token setup](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens)
3. Set these Netlify environment variables for Functions and redeploy.

| Variable | Value |
| --- | --- |
| `APPLE_TEAM_ID` | Apple Developer Team ID |
| `APPLE_KEY_ID` | MusicKit Key ID |
| `MUSICKIT_PRIVATE_KEY` | Full contents of the MusicKit .p8 file |
| `NEEDL_ORIGIN` | Optional HTTPS site origin. Defaults to the request origin. |

Keep the private key in Netlify's environment variables. On the deployed site, open **Record shelf → Playlists → Connect Apple Music**. After initialization, tap **Connect Apple Music** again to authorize your library.

MusicKit is used for playlists and catalog search. Apple Music tracks open in Apple Music for playback.

## Spotify Personal tier

On https://needl-music.netlify.app/, open **Record shelf → Playlists → Spotify mode → Connect Spotify**. The OAuth callback must match the registered redirect URI, including the trailing slash. Spotify PKCE uses the public client ID and temporary values stored in browser session storage. No Spotify secret or Netlify environment variable is needed. Disconnect from the Playlists tab to remove the session from the browser.

Spotify Personal access requires the app owner to have Premium and other accounts to be allowed in the Spotify developer dashboard. Spotify's browser player also requires an eligible Premium account. On iPhone, tap a Play button directly to activate playback. If Safari or a home-screen web app cannot initialize the player, use the track link to open Spotify. The queue shows Spotify's current queue and supports adding tracks. Spotify's API does not provide a remove or reorder operation for this queue. Personal tier playlist tracks are limited to playlists you own or collaborate on.

Spotify mode uses standard player controls and displays full, static cover artwork. The local and Apple Music view remains available at the home page. Sign in only to your own authorized Spotify account. This project is for personal, noncommercial use.

- [Spotify Personal access](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers)
- [Spotify PKCE](https://developer.spotify.com/personal/documentation/web-api/tutorials/code-pkce-flow)
- [Spotify playback and iOS](https://developer.spotify.com/documentation/web-playback-sdk/tutorials/getting-started)
