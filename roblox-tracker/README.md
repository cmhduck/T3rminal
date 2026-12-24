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
2. Open **Settings** (the gear) and follow the link to create a Roblox API key. This loads your earnings, daily players, sessions, playtime, paying players and next-day retention, including past days. Earnings go back up to four years and everything else one year.
3. On the **Money** tab, tap the plus button when Roblox pays you or you spend money on a game.

For group games, create the key with an account whose group role can see the game's analytics.

## Use it on your iPhone

Stud Ledger is a web app you can add to your home screen. It then opens full screen, like any other app. Your computer has to stay on and running it, because Roblox doesn't let a web page load this data by itself.

1. On your computer, start it with `python3 app.py --phone`. It prints an address and a passcode. If your computer asks whether to allow incoming connections, allow them.
2. With your iPhone on the same Wi-Fi, open that address in Safari.
3. Tap **Share**, then **Add to Home Screen**.
4. Open it from the home screen and enter the passcode. You only do this once.

To change the passcode and sign out every device, such as after losing a phone, run `python3 app.py --phone --new-passcode`.

If the icon stops working after a while, your computer's address has probably changed. Reserve the address in your router's settings, or add the new one to your home screen.

Over Wi-Fi the connection isn't encrypted, so only use `--phone` on a network you trust.

**Away from home:** install [Tailscale](https://tailscale.com/download) (free for personal use) on your computer and iPhone and sign in to both with the same account. Keep Stud Ledger running with `--phone`, run `tailscale serve --bg 8787` on the computer, and use the `https://` address it prints in steps 2 to 4. This connection is encrypted, and the app can show the last saved numbers when it's offline.

## How the money is worked out

- **Earned** is the revenue Roblox reports for each game, times the dollars-per-Robux rate in Settings. It's an estimate: Roblox can hold or cancel some earnings, and each payout uses the rate that applied when the Robux were earned.
- **Not cashed out yet** is everything earned, minus cash-outs and Robux you logged as spent. Each dot is 1,000 Robux, and all 30 filled means you've reached Roblox's minimum. If it doesn't match Roblox, enter your real Earned Robux balance in Settings and the app counts forward from there.
- The rate starts at 0.0038, [Roblox's standard rate](https://create.roblox.com/docs/production/monetization/developer-exchange). Some purchases by US players verified as 18 or older earn 0.0054.
- Days run midnight to midnight UTC, as on Roblox. The newest day or two may be missing until Roblox publishes them.

## Your data

Everything is saved in a `.stud-ledger` folder in your home folder, outside this project. That includes your API key, unencrypted, so don't share the folder. The app only accepts connections from your own computer unless you start it with `--phone`, and it only talks to Roblox.

Live player counts are recorded every 10 minutes, but only while the app is running.

## Tests

```
python3 -m unittest discover tests
```
