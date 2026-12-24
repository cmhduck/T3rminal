# Stud Ledger

Tracks your Roblox games' stats and the money they make. It runs on your own computer and opens in your browser.

## Start it

You need [Python](https://www.python.org/downloads/) 3.9 or newer. There is nothing else to install.

```
cd roblox-tracker
python3 app.py
```

On Windows, use `py app.py`. To look around with made-up data first, add `--demo`.

## Set it up

1. Type your Roblox username, or paste a game or group link, and tick your games. Player counts, visits, favorites and likes work right away.
2. Open **Settings** and follow the link to create a Roblox API key. This loads your earnings, daily players, sessions, playtime, paying players and next-day retention, including past days. Earnings go back up to four years and everything else one year.
3. Use **Add entry** in the money log when Roblox pays you or you spend money on a game.

For group games, create the key with an account whose group role can see the game's analytics.

## How the money is worked out

- **Earned** is the revenue Roblox reports for each game, times the dollars-per-Robux rate in Settings. It's an estimate: Roblox can hold or cancel some earnings, and each payout uses the rate that applied when the Robux were earned.
- **Not cashed out yet** is everything earned, minus cash-outs and Robux you logged as spent. If it doesn't match Roblox, enter your real Earned Robux balance in Settings and the app counts forward from there.
- The rate starts at 0.0038, [Roblox's standard rate](https://create.roblox.com/docs/production/monetization/developer-exchange). Some purchases by US players verified as 18 or older earn 0.0054.
- Days run midnight to midnight UTC, as on Roblox. The newest day or two may be missing until Roblox publishes them.

## Your data

Everything is saved in a `.stud-ledger` folder in your home folder, outside this project. That includes your API key, unencrypted, so don't share the folder. The app only accepts connections from your own computer and only talks to Roblox.

Live player counts are recorded every 10 minutes, but only while the app is running.

## Tests

```
python3 -m unittest discover tests
```
