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
- `server.ts` startar Next.js och Socket.IO på samma HTTP-server.
- `server/game-manager.ts` sköter rum, spelarplatser, dragvalidering och resultat.

Spelstatus lagras i serverprocessens minne. En omstart av servern avslutar därför
aktiva rum.

## Driftsättning

Vercel kör Next.js som serverless-funktioner och startar inte den egna
Socket.IO-servern i `server.ts`. För multiplayer:

1. Skapa en persistent Node-webbtjänst från `render.yaml` på Render.
2. Sätt Vercel-variabeln `NEXT_PUBLIC_SOCKET_URL` till tjänstens HTTPS-adress,
   exempelvis `https://chessify-realtime.onrender.com`, och driftsätt om.
3. Behåll `SOCKET_CORS_ORIGINS` på Render inställd på appens Vercel-origin.

Render Free kan pausa tjänsten efter inaktivitet. Första anslutningen efter paus
kan därför ta en stund. Spelrum ligger i minnet och försvinner vid omstart.

## Kontroller

```bash
npm run typecheck
npm test
npm run build
```
