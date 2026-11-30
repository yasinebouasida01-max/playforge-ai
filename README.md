# PLAYFORGE AI

A responsive multiplayer mini-game platform with moderator-controlled QR joining and an AI-assisted game builder.

## Requirements
- Node.js 18 or newer
- An internet connection for package installation
- Optional: Anthropic API key for live AI assistance

## Run locally
1. Extract the ZIP.
2. Open a terminal in the `playforge-ai` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Change `ADMIN_PASSWORD` in `.env`.
6. Optional: add your `ANTHROPIC_API_KEY` to enable the real AI endpoint.
7. Run `npm start`.
8. Open `http://localhost:3000`.

To let phones on the same Wi-Fi join, open `http://YOUR-COMPUTER-LAN-IP:3000` on the host and ensure port 3000 is allowed through the computer firewall. The QR code uses the address visible to the host browser. For internet access, deploy the app to a Node.js host with HTTPS and set your public URL as the browser origin.

## Demo flow
1. Open the site and choose **Moderator**.
2. Enter the password configured in `.env`.
3. Create a session and choose a game.
4. Show the QR code to participants.
5. Participants scan it, enter a nickname, and request access.
6. Approve players in the moderator panel.
7. Start the game, then reveal results.
8. Open **AI Game Studio** to describe a game idea and generate a playable HTML prototype.

## Included
- Moderator login and session creation
- QR code and short join PIN
- Live join requests, approval/rejection, lobby, start/end controls
- Quiz, reaction, memory and word mini-games
- Live leaderboard and results screen
- AI game design assistant and HTML prototype generation
- Mobile-responsive UI

## Important production notes
This is a runnable MVP, not a hardened public production service. Sessions are held in server memory and reset when the server restarts. Use HTTPS, a persistent database, rate limiting, stronger identity/access controls, content moderation, and sandboxed execution before public deployment. User-generated HTML previews run in a sandboxed iframe with scripts enabled; do not remove the iframe sandbox. Never publish your `.env` file or API key.

The moderator password is a shared event password for this MVP. For a public launch, replace it with individual administrator accounts and secure session management.
