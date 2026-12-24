# Hawkly for the web

Game analytics for games that run in the browser: Phaser, three.js or plain canvas. Sessions, performance and errors
are automatic; you add your game's own events.

```sh
npm install @hawkly-dev/web
```

```ts
import { Hawkly } from "@hawkly-dev/web";

Hawkly.init({
  publicKey: "gh_pk_…", // from the dashboard
  configUrl: "https://ingest.hawkly.dev",
  game: "my-game", // fixed name: keeps your data apart from other games on the same site
  version: "1.4.0", // your game's version
  engine: "phaser 3.90", // optional
});

Hawkly.setScene("level_1");
Hawkly.event("card_picked", { card: "tractor" });
```

Without a bundler, `dist/hawkly.min.js` defines `window.Hawkly`.

## API

| Call                                          | What it records                                |
| --------------------------------------------- | ---------------------------------------------- |
| `event(name, props?)`                         | Something that happened                        |
| `metric(name, value, props?)`                 | A number                                       |
| `progress(step, "start"\|"complete"\|"fail")` | Progress through a step                        |
| `earn(currency, amount)` / `spend(…)`         | Economy                                        |
| `newPlayer()`                                 | Marks a new player, once per device            |
| `setScene(name)`                              | Where the player is; there is no engine to ask |
| `setSessionProperty(key, value)`              | Sent with the session (`null` removes)         |
| `setSteamId(id)`                              | Optional, for games wrapped for Steam          |
| `setConsent(granted)` / `forgetMe()`          | Privacy                                        |
| `getPlayerId()`                               | The anonymous ID; empty until `init` resolves  |
| `close()`                                     | Ends the session and stops the SDK             |

Calls made right after `init` are kept until it resolves. The SDK never throws into your game.

## Debug builds

On `localhost` the SDK is in debug: it sends every few seconds, warns about invalid events and is never sampled. Pass
`debug: true` or `debug: false` to override it.

Automated browsers (`navigator.webdriver`) are ignored unless you pass `allowAutomation: true`.

## Development

```sh
pnpm --filter @hawkly-dev/web build
pnpm --filter @hawkly-dev/web test
pnpm --filter @gamehawk/scripts exec tsx ../sdk/web/tests/integration.ts   # conformance suite, in Chromium
```
