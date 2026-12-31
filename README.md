# Moist Apps website

Plain HTML, CSS and JavaScript, hosted on GitHub Pages at https://moistappcreator.github.io/. There is no build step.

| Path | What it is |
|---|---|
| `index.html` | Home page: playable sign, filter, sorting and all games |
| `assets/site/` | Styles, scripts, fonts, game logos and previews |
| `assets/splash/` | Splash video and player. Add `?splash` to the address to replay it |
| `GoblinRun/`, `Floatily/`, `DrainDream/`, `RobotRunner/` (Code Sprint), `StratandMatch/`, `JSgame/` (Blocks), `RobotRunnerMapMaker/` | Games that run in the browser |
| `AsteroidsGame/`, `RobotRunnerMapMakerDL/` | Windows downloads |
| `GamePromo/` | Original promo art |
| `alphabuildspage.html`, `Nettest/` | Test builds, not linked from the home page |

Game folders keep their names so that old links and store pages still work.

## Add a game

1. Put the game in its own folder.
2. Add a logo to `assets/site/logos/` and a 16:9 preview to `assets/site/previews/`.
3. Copy one `<li>` in `index.html` and change its links, text and `data-where` (`browser`, `windows` or both). Set `data-date` to the release date and place it so the list stays newest first.

To add screenshots, put them in `assets/site/shots/<game>/` with a 240 px tall `-thumb` copy of each, then copy a `.media` block from `index.html`. Keep the promo as the first button.

## Preview locally

    python -m http.server 8000
