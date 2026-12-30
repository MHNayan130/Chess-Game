# Chess

A browser chess game built with TypeScript, HTML and CSS.

## Features
- Play offline on one computer, against the computer, or with a friend through a link
- Clocks, time limits, forfeit and match history
- Videos for captures, castling, promotion and checkmate
- 30-move rule against a lone king

## Run it
Install [Node.js](https://nodejs.org) (LTS version), then:

    npm install
    npm run dev

## Videos
Put clips in `public/videos/` with these names: `pawn-dies.mp4`, `knight-dies.mp4`,
`bishop-dies.mp4`, `rook-dies.mp4`, `queen-dies.mp4`, `castle.mp4`, `promotion.mp4`,
`checkmate.mp4`. The game works without them.

## Put it online with GitHub Pages
1. Push this project to the `main` branch.
2. In the repository, open Settings > Pages and set Source to **GitHub Actions**.
3. Open the Actions tab and run "Deploy" (or push again).

## Built with
[chess.js](https://github.com/jhlywa/chess.js), [PeerJS](https://peerjs.com) and [Vite](https://vite.dev).
