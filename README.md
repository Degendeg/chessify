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

## Kontroller

```bash
npm run typecheck
npm test
npm run build
```
