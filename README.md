# Hawkly for the web

[Hawkly](https://hawkly.dev) is game analytics for retention and player behavior: see where players quit, what brings
them back and how each version changed it. This package is for games that run in the browser, made with Phaser,
three.js, PixiJS or plain canvas. Sessions, performance and errors are automatic; you add your game's own events.

**[Documentation](https://hawkly.dev/docs/web/)** · [Quickstart](https://hawkly.dev/docs/quickstart/) ·
[Create an account](https://app.hawkly.dev)

Game made in Godot or Unity? Use [its own SDK](https://hawkly.dev/docs/sdks/): it covers Web exports.

```sh
npm install @hawkly-dev/web
```

```ts
import { Hawkly } from "@hawkly-dev/web";

Hawkly.init({
  publicKey: "gh_pk_…", // from the dashboard
  configUrl: "https://ingest.hawkly.dev",
  game: "my-game", // fixed name, never change it: the player id is stored under it
  version: "1.4.0", // your game's version
  engine: "phaser 3.90", // optional
});

Hawkly.setScene("level_1");
Hawkly.event("card_picked", { card: "tractor" });
```

Without a bundler, load the minified file, which defines `window.Hawkly`:

```html
<script src="https://cdn.jsdelivr.net/npm/@hawkly-dev/web@0.1.1/dist/hawkly.min.js"></script>
```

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

Calls made right after `init` are kept until it resolves. The SDK never throws into your game. If you need the player's
consent first, call `init` only after they accept.

## Debug builds

On `localhost` the SDK is in debug: it sends every few seconds, warns about invalid events and is never sampled. Pass
`debug: true` or `debug: false` to override it: a staging site needs `true`, and the published build of a game wrapped
with Electron, Tauri or Capacitor, which runs from `localhost`, needs `false`.

Automated browsers (`navigator.webdriver`) are ignored unless you pass `allowAutomation: true`.

## License

[MIT](LICENSE). Questions: contato@hawkly.dev.
