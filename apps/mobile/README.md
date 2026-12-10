# Ourly for iPhone

Expo (SDK 58) app that shares `@ourly/core`, `@ourly/data` and `@ourly/theme` with the website.
Same Supabase project, same accounts, same data.

**Tabs:** Today (overdue, today's schedule, what's due), Calendar (month grid + day agenda),
To-dos (by urgency, with progress fill), Shopping (the family list, grouped by aisle, live),
Settings (name, week start, theme, sign out).
Tap anything to edit it; press and hold a to-do or shopping item for quick actions.
Repeating to-dos tick off one day at a time, like on the website.
Budget, GymView and family invites stay on the website for now (Settings links to them).

**Widget:** "Due today" home-screen widget (small, medium, large, and lock screen), built in
SwiftUI in `targets/widget`. The app writes the next 7 days of lists into a shared App Group,
so the widget rolls over at midnight on its own. It refreshes whenever the app is opened or
a to-do changes; if the app hasn't run for a week it asks you to open it.

## Run it on your Mac

You need: a Mac with **Xcode** (from the App Store, opened once to install its components),
**Node 22**, and **CocoaPods** (`brew install cocoapods`).

```bash
cd ~/dev/ourly            # your clone; `git pull` first
corepack enable           # gives you pnpm 10
pnpm install
```

### 1. Set your Apple Team ID (once)

Open `apps/mobile/app.json` and add your team id under `ios`:

```json
"ios": {
  "appleTeamId": "ABCDE12345",
  ...
}
```

Find it at developer.apple.com > Account > Membership details, or in Xcode > Settings >
Accounts > your Apple ID > the team's id. A free Apple ID works for running on your own
phone (the build expires after 7 days). If Xcode refuses the **App Groups** capability on a
free account, the widget needs the paid Apple Developer Program; everything else still runs.

### 2. Build and run

```bash
cd apps/mobile
npx expo prebuild -p ios --clean   # generates ios/ (never edit it; it's rebuilt each time)
npx expo run:ios                   # iPhone simulator
npx expo run:ios --device          # your iPhone, plugged in by cable and unlocked
```

On the phone the first time: Settings > General > VPN & Device Management > trust your
developer certificate, and turn on Settings > Privacy & Security > Developer Mode.

If signing fails, open `ios/Ourly.xcworkspace` in Xcode, pick your team under
Signing & Capabilities for **both** the `Ourly` and `OurlyWidget` targets, and press Run.

### 3. Add the widget

Long-press the home screen > Edit > Add Widget > search "Ourly" > pick a size.

### Quick look without building (Expo Go)

`npx expo start` in `apps/mobile`, then scan the QR code with the Expo Go app. Everything
except the widget works there.

### TestFlight later (optional)

`npx eas-cli@latest build -p ios --profile production` then `npx eas-cli@latest submit -p ios`.
Needs the paid developer program. `eas.json` is already set up.

## How it's put together

- `src/app` – screens (Expo Router). `item.tsx` is the create/edit sheet.
- `src/lib` – Supabase client (session kept in AsyncStorage), auth, theme, widget sync.
- `metro.config.js` – forces one copy of React/React Query across the workspace. Without it
  `packages/data` loads its own React and hooks crash with "Invalid hook call".
- Form logic (`itemForm.ts`), the agenda (`agenda.ts`) and the widget payload (`widget.ts`)
  live in `packages/core` with unit tests, so web and phone behave the same.
- Supabase URL and publishable key (both public) are in `app.json` > `extra`.
  `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` override them.
- Password reset and sign-up confirmation links open the website.
