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
