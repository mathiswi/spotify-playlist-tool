# Spotify Tracklab

[![CI](https://github.com/mathiswi/spotify-playlist-tool/actions/workflows/ci.yml/badge.svg)](https://github.com/mathiswi/spotify-playlist-tool/actions/workflows/ci.yml)

Combine playlists, albums and search results into one track list, clean it up, and save it back to Spotify as a new playlist.

![Selecting playlists to load tracks from](docs/screenshots/playlists.png)

## Features

- **Combine sources:** load tracks from several playlists, saved albums and Spotify search at once
- **Clean up:** filter, sort, spot duplicates, and select by track or album
- **Save:** turn the selection into a new Spotify playlist
- **Bulk import:** paste a plain-text song list and match each line to a Spotify track
- **Manage playlists:** change visibility or delete many playlists in one go

| Manage tracks | Bulk import |
| --- | --- |
| ![Filtering and selecting tracks](docs/screenshots/tracks.png) | ![Matching a pasted song list](docs/screenshots/import.png) |

<sub>Screenshots use demo data.</sub>

## Tech stack

Next.js 16 (App Router, Server Actions), React 19, TypeScript, Auth.js, Zustand, Tailwind CSS, shadcn/ui

## How it works

- **Loading:** library pages and playlists are fetched in parallel, then tracks are deduplicated by ID.
- **Rate limits:** bulk edits run three at a time, and visibility changes respect Spotify's `Retry-After` header.
- **Bulk import:** Gemini parses the pasted list if an API key is set. Otherwise, or if the call fails, a rule-based parser takes over.
- **Sessions:** expired Spotify tokens are refreshed automatically.

## Run locally

You need Node.js 20.9+, a [Spotify app](https://developer.spotify.com/dashboard) and an HTTPS tunnel such as [ngrok](https://ngrok.com), because Spotify doesn't accept `localhost` redirect URIs.

1. Install the dependencies and create your env file:

   ```bash
   git clone https://github.com/mathiswi/spotify-playlist-tool.git
   cd spotify-playlist-tool
   npm install
   cp .env.example .env
   ```

2. Start the tunnel with `ngrok http 3000`.
3. In your Spotify app, add the redirect URI `https://<your-tunnel>/api/auth/callback/spotify`.
4. Fill in `.env`. Use the tunnel URL for `NEXTAUTH_URL`, and generate `NEXTAUTH_SECRET` with `openssl rand -base64 32`. `GEMINI_API_KEY` is optional.
5. Run `npm run dev` and open the tunnel URL.

Run the tests with `npm test`. CI also runs lint, type check and build on every push to `main`.
