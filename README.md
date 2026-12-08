# Chessify

En avskalad schackapp med Next.js App Router, TypeScript, Tailwind CSS,
Socket.IO och `chess.js`.

## Kom igång

```bash
npm install
npm run dev
```

Öppna `http://localhost:3000` i två webbläsarfönster för att spela tillsammans.
För en produktionskörning, bygg först med `npm run build` och starta sedan med
`npm start`.

## Struktur

- `src/app` innehåller App Router-sidor och globala stilar.
- `src/components/ChessifyApp.tsx` innehåller startsidan och spelgränssnittet.
- `src/lib/game-types.ts` delar socket- och speltyper mellan klient och server.
- `server.ts` startar Next.js och Socket.IO lokalt.
- `api/socket-io.ts` är Vercel Functions Socket.IO-endpointen.
- `server/game-manager.ts` sköter rum, spelarplatser, dragvalidering och resultat.

I produktion lagras spelstatus i Redis och Socket.IO använder Redis-adaptern för
att skicka händelser mellan Vercel-funktionsinstanser. Lokalt lagras status i
serverprocessens minne.

## Driftsättning på Vercel

1. Skapa en Redis-databas via Vercel Marketplace.
2. Lägg databasens TLS-anslutningsadress som `REDIS_URL` i Vercel-projektets **Settings → Environment Variables**. Hämta Redis-/TLS-URL:en från databasens Connect-vy; Upstash REST-URL och REST-token är inte samma sak. Sätt variabeln för Production och Preview. Lägg aldrig in hemligheten i klientkod.
3. Kontrollera att **Fluid Compute** är aktiverat under **Settings → Functions**. WebSocket-stöd kräver det.
4. Driftsätt om projektet. Klienten ansluter till `/api/socket-io/socket.io` med WebSocket-transport och återansluter automatiskt. Sparad rumskod och token återställer spelarplatsen efter återanslutning.

Vercel stänger WebSocket-anslutningar när funktionskörningen når sin tidsgräns. Klienten ansluter då igen och återställer spelet från Redis. För lokal utveckling behövs ingen `REDIS_URL`; `server.ts` använder minne.

## Kontroller

```bash
npm run typecheck
npm test
npm run build
```
