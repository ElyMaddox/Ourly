# Ourly for iPhone

Expo (SDK 58) app that shares `@ourly/core`, `@ourly/data` and `@ourly/theme` with the website.
Same Supabase project, same accounts, same data.

**Same features as the website**, laid out for a phone:

- **Planner:** Calendar and To-dos on one tab (switch at the top). Day, week and month views,
  Today and ‹ › buttons, a "Show" filter per calendar, search (magnifier), the time zone
  notice and the unknown-type warning. Tap an empty slot to add there, tap a day header for an
  all-day item. Press and hold a block, then drag to move it (across days in week view); press
  and hold its bottom edge to change its length. Month: tap a day to open it.
- **To-dos:** quick add with urgency dots (a day or time at the end sets the due date),
  All / Due today with overdue on top, the archive. Each row fills with progress: drag the
  strip under it. Press and hold a row to move it to another urgency, schedule/unschedule it,
  set progress or delete it.
- **Item editor:** everything on the web, including "next N events", Duplicate and Created by.
- **Shopping:** the family list, grouped by aisle, live.
- **Gym:** workouts (stats, repeat a workout), the set-by-set workout editor with last time's
  numbers, the exercise library with custom exercises, and progress charts. lb/kg switch.
- **Budget:** Overview, Spending, Budgets and Accounts, for you or a family. Link a bank with
  Plaid's iPhone SDK (it uses the website's `/api/plaid` routes, so the site must be live).
- **Settings:** theme, name, color, time zone, week start, archive days, event type colors,
  custom types, family types, change password, sign out. **Family** (from Settings): members,
  invite (share sheet with link and code), join with a code, leave, create.
  `ourly://join/CODE` also joins.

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

Not anymore: the app now uses native modules (Plaid, SVG charts) that Expo Go doesn't have.
Use `npx expo run:ios` (above), which makes a development build with them.

### Bank linking on the phone (Plaid)

In the Plaid Dashboard (Developers > API > Allowed iOS bundle IDs, or the
"Link customization / OAuth" settings), add the bundle ID `com.elymaddox.ourly` for each
environment you use. Banks that sign in with OAuth (Chase, for example) may also need a
redirect URI; if one fails, check Plaid's iOS OAuth guide. The link token comes from the
website, so nothing secret is in the app.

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
