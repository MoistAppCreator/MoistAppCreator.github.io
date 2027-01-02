# Moist Apps website

Plain HTML, CSS and JavaScript, hosted on GitHub Pages at https://moistappcreator.github.io/. There is no build step.

| Path | What it is |
|---|---|
| `index.html` | Home page: playable sign, filter, sorting and all games |
| `assets/site/` | Styles, scripts, fonts, game logos and previews |
| `assets/splash/` | Splash video and player. Plays on every load of the home page |
| `GoblinRun/`, `Floatily/`, `RockWrecker/`, `DrainDream/`, `RobotRunner/` (Code Sprint), `StratandMatch/`, `JSgame/` (Blocks), `RobotRunnerMapMaker/` | Games that run in the browser |
| `AsteroidsGame/`, `RobotRunnerMapMakerDL/` | Windows downloads |
| `GamePromo/` | Original promo art |
| `alphabuildspage.html`, `Nettest/` | Test builds, not linked from the home page |

Game folders keep their names so that old links and store pages still work.

## Add a game

1. Put the game in its own folder.
2. Add a logo to `assets/site/logos/` and a 16:9 preview to `assets/site/previews/`.
3. Copy one `<li>` in `index.html` and change its links, text and `data-where` (`browser`, `windows` or both). Set `data-date` to the release date, write the same date in the `Original Release Date` line, and place it so the list stays newest first: the order in the file is the "Newest first" order.

To add screenshots, put them in `assets/site/shots/<game>/` with a 240 px tall `-thumb` copy of each, then copy a `.media` block from `index.html`. Keep the promo as the first button.

## Change a script or style

Browsers keep old copies for a while. After editing `site.css`, `home.js` or `splash.js`, raise the number in `?v=3` everywhere it appears in the `.html` files, so nobody gets a new page with an old script. When replacing an image or clip under the same name, do the same with its address in `index.html`.

## Rock Wrecker

The source is in the `web/` folder of the Rock_Wrecker repository.

- `RockWrecker/` on the site is an exact copy of `web/dist` from the game's repository. Never edit it on the site: change the source, run `npm test` and `npm run build`, then replace the whole folder, because the script and style names change with every build.
- The home page entry (`<li id="rock-wrecker">` in the site's `index.html`) is the current one. The `entry.html` inside `rock-wrecker-site-package.zip` is the first draft: it listed the game as browser only and had no `?v=2` on the images.
- It is listed under both Browser and Windows, because the original Windows game is still on Steam and itch.io.
- Its date is still the original release, 2022-07-14, so it sits between Eldurret and Drain Dream. To count the browser version as new, change `data-date` and move the entry up the list.
- Combos, the crunch battery and many upgrades exist only in the browser version. Don't promise them for the Windows one. The YouTube trailer shows the original.
- Images that replaced older ones have `?v=2` in the entry; the logo, clip, poster and promo thumbnail have `?v=3`. Raise it when replacing them again.
- The game needs WebGL 2, loads nothing from other sites and saves progress in `localStorage` under `rockwrecker.save`.
- These notes are in both repositories: `README.md` of the site and `web/README.md` of the game. Change both together.

## Preview locally

    python -m http.server 8000
