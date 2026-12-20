# Handoff — current state

**This is a living document. Overwrite it; do not append.** State, open work and
pointers only — lessons live in `.claude/docs/gotchas.md`, history in
`docs/audit/ui-audit-plan.md`. Keep it short: every session reads it.

Last rewritten 2026-12-20, after a code audit (`258335f`, findings 121–125, all
fixed; details under "Last done"). **App Review rejected 1.0 (2)** with three
launch-crash logs (iPad15,3, iPadOS 27.2). Cause found, fixed and verified on
iOS 27.2 simulators (`2223156`, UIScene lifecycle since build 3). Capacitor is
now 8.6.3 (`cce15ee`, fixes a critical `@capacitor/ios` advisory). **1.0 (4) is
uploaded to App Store Connect (2026-12-15 15:59, archived from `855c22c`), not
yet attached or resubmitted** — see "Next". 1.0 (3) went up earlier that day
without `ad2b270`; don't attach it. `npm audit` is clean (`5f2993a`). `258335f` builds
`index-BwO5KFY-.js`, pushed 2026-12-20; every simulator has it (table below).
Build 4 carries the earlier `index-CK2fTV8H.js`: it lacks `04a912d`'s five copy
lines, `cb2e15b` and `258335f`. All three ship in the next build; nothing in them
blocks the resubmission. A `/mobile` audit on 27.2 (2026-12-12)
passed the keyboard inset (sign-in, composer, profile modal), Dynamic Type and
safe areas, and fixed both its findings, each iPad-only: the window controls
covered the header (`56383be`, native) and the splash jumped sideways at
hand-off (`f478a9f`, CSS). A third iPad fix, in build 4: iPadOS 27.3's
enlarge/rotate buttons covered "new entry" (`ad2b270`, native). Mood art is on hold (your call, 2026-09-30) — don't raise it.

---

## Next — in this order

1. **App Store Connect — you do this.** Once build 1.0 (4) has finished
   processing (it shows under TestFlight / the version's Build section; Apple
   emails when it is ready), attach **4, not 3**, to version 1.0, send the reply below in
   Resolution Center, and resubmit. You submit; an agent doesn't. If a Missing
   Compliance prompt appears, the answer is no non-exempt encryption (already
   `ITSAppUsesNonExemptEncryption` NO).
2. **Before resubmitting, check Supabase is still `ACTIVE_HEALTHY`** — it was
   on 2026-12-15 (management API); it paused once this month, and the
   reviewer's `retrodemo` account depends on it.

What was uploaded (2026-12-15 15:59, `xcodebuild -exportArchive` with
`destination` `upload`, log said "Upload succeeded."):
`~/Library/Developer/Xcode/Archives/2026-12-15/App 2026-12-15 1.0 (4).xcarchive`,
signed Apple Distribution (VUHVZ7V5M8), Xcode 27.3 with the iOS 27.3 SDK, bundle
`index-CK2fTV8H.js`, Capacitor 8.6.3, all three iPad fixes; the same signing as
`export-1.0-4/App.ipa` beside it (signature valid, `get-task-allow` false).
Launch check, Debug build 4 from the same Xcode: iPhone 17 Pro and iPad Air
cold-launch on iOS **27.2 and 27.3** (runtime 24C64); on both iPhones, warm and
cold deep links show the expired-link toast (it lasts 5 s — screenshot within
that); on the 27.3 iPad, signed in, "new entry" and the composer's and profile
editor's buttons sit above the system buttons. Build 4 is now used: **any later
upload needs `CURRENT_PROJECT_VERSION` 5.** Re-archive recipe: guide Part 1.
Ignore 1.0 (3) (uploaded 14:21 from `65855c0`; its archive is beside 4's) and
`Archives/2026-12-10/` (Capacitor 8.1, GHSA-rvm3-566m-v7fv).

**Resolution Center reply (draft — edit freely):**

> Hello, and thank you for the crash logs.
>
> The app was terminated at launch on iPadOS 27.2 because it had not yet adopted
> the UIScene lifecycle, which iOS 27 requires of apps built with its SDK. Build
> 1.0 (4) adopts it. We reproduced the crash with the previous build on iPadOS
> 27.2 and iOS 27.2, and confirmed that 1.0 (4) launches normally on both,
> including when it is opened from a link, and on iPadOS and iOS 27.3.
>
> Build 1.0 (4) is attached to this submission. The demo account in the review
> notes is unchanged.
>
> Thank you.

Your App Store Connect decisions, not recorded as made: the Digital Services
Act trader declaration (App Information); Pricing and Availability — untick
**China mainland** (ICP licence; YouTube blocked), **Australia** is your call;
automatic vs manual release after approval.

After approval: the real-device checks under "Waiting for you" need your iPhone
registered with the team (plug it in with Xcode open).

## Keep sessions lean — you are hitting usage limits

You reported (2026-10-07) that a new chat starts around **300k tokens of cache**
and limits arrive too soon. Every session:

- Read this file, then **only the `gotchas.md` section** for the area you touch
  (grep the heading) — not the whole file. Grep the audit plan; never read it whole.
- Screenshots at `scale: 0.4`–`0.5`, and prefer `read_page`/`get_page_text`.
  One simulator unless the task is about a specific width.
  The simulator panel's screenshot is always full size — capture with `simctl io`
  and shrink with `sips -Z 600` instead (`gotchas.md` → "Simulator and
  verification"). Taps render a beat late: tap, wait ~2s, then screenshot.
- No subagents. Don't re-verify what this file says is verified.
- Finish one task per chat; hand off and start fresh rather than running long.

## Last done

- **2026-12-20, code audit (React 19, TS, Vite, Supabase, Capacitor, a11y best
  practice and "AI slop")**, report in the side-session notes
  (`code-audit-2026-12-19.md`). You picked "fix all but copy": findings 121–125 in
  the audit plan, one commit `258335f`. What changes for users: the composer now
  says why a save failed (the hourly limit, offline, a field too long) instead of
  "couldnt post that" (121); an entry or report is never sent twice on a flaky
  connection (122). Prod: `20261219000000` applied through the Management API
  (anon loses seven RPCs, `is_admin()` granted to `authenticated` first, two
  `search_path`s, 11 policies use `(select auth.uid())`, `pg_graphql` dropped);
  verified by role privileges, a rolled-back `DO` block as `authenticated`, anon
  REST calls and the advisors. Edge functions redeployed on `Deno.serve` and
  `npm:` supabase-js. Seen on the 27.2 iPhone 17 Pro with an approved,
  reverted `ldonald234` fixture. Skipped by your choice: two copy findings (the
  moderation messages' corporate voice, "sign in 2 continue ur journey"). Not
  done: leaked-password protection (Pro plan), the React Compiler (optional).
- **2026-12-16, /adversarial-review of everything since 2026-10-22** (log in the
  audit plan). Finding 118 (MED) fixed and live in prod: finding 115's fix could be
  bypassed by inserting a block straight into `user_blocks` over REST, then reading
  the name from `get_blocked_users`. `20261216000000` (applied through the
  Management API) drops that INSERT policy and grant; verified read-only, and all
  10 privacy smoke checks pass. No real block was made to test it (prod write).
  Then the two LOWs: the privacy page now names YouTube (finding 119, `2fabe39`),
  and reacting to an entry deleted elsewhere says "~ that entry is gone ~" instead
  of "reacting too fast" (finding 120, `cb2e15b`; the 42501 reproduced in prod, and
  the message seen on the 27.2 iPhone 17 Pro with an approved `ldonald234` fixture,
  re-diffed clean). The bundle is now `index-Dhtrq7pq.js`, installed on all eleven
  simulators; build 4 carries an older one, so it ships in the
  next build.
- **2026-12-15, five generic copy lines rewritten** (`04a912d`, live on the web,
  not in build 4). An "AI slop" review found the app mostly authored; the real
  tells were app-store taglines in ur-speak. Changed: intro slides 1 and 3, the
  profile editor subtitle, the delete heading ("leaving 4 good?") and the email
  placeholder (`glitterqueen2005@example.com`). Your call from that review: the
  2005 theme beats "looks AI-made" — sparkles, emoji, pastels and boxed sections
  stay. Seen on the 17e with the new build; the settings subtitle is unchanged.
- **2026-12-10, `npm audit` 26 → 0** (`5f2993a`). In-range fixes (`ws` 8.23.2,
  vite, vitest, …); rimraf 6.1.4 within the Capacitor CLI's range; `tar`
  overridden to `^8.1.7` for `@capacitor/cli` only, since even its 9.1.1 asks
  for `^7` — drop the `overrides` block once a CLI release takes tar 8; sharp
  0.35.6. The built bundle is unchanged, so no reinstall was needed.
  **`scripts/generate-icons.mjs` would overwrite the themed splash** from
  `32138fe` with its old flat one — run it only for the icons.
- **2026-12-10, Capacitor 8.1 → 8.6.3** (every `@capacitor/*` at its latest
  8.x). Fixes the critical GHSA-rvm3-566m-v7fv ("remote content can be loaded at
  the app origin"): `@capacitor/ios` 8.0.0–8.4.2 and 8.5.0 are affected, 8.4.3
  and 8.5.1+ patched. `npm audit --omit=dev` no longer lists it. The native code is `capacitor-swift-pm`, pinned `exact`
  in `CapApp-SPM/Package.swift`; `npx cap sync ios` moves the pin. Xcode then
  kept reusing 8.1's precompiled module ("cannot find 'SceneDelegateProxy'")
  until `ios/DerivedData/Build/Intermediates.noindex/SwiftExplicitPrecompiledModules`
  was deleted. `SceneDelegate.swift` is now 8.5's template: window and the one
  `CAPBridgeViewController` made in code, callbacks to `SceneDelegateProxy`;
  Info.plist drops `UISceneStoryboardFile` (with it iOS builds a second, unused
  bridge). **Seen on iOS 27.2, iPhone 17 Pro and iPad Air 11 M3 (Debug, build
  still 3):** one `Loading app at` per launch; `#/u/retrodemo` cold and warm;
  the expired-link toast; `appStateChange` false → true; a song link opens the
  Safari sheet; status bar. The launch `JS Eval error` is gone on iPhone (iPad
  still logs two). **The signed 1.0 (3) archive predates this and still ships
  8.1: re-archive before any upload** (3 was never uploaded, so it can stay 3).
- **2026-12-10, App Review crash → build 1.0 (3)** (`2223156`). All three logs:
  `EXC_BREAKPOINT` in
  `___UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption_block_invoke`
  0.05–0.09s after launch. iOS 27 asserts when an app built with its SDK has no
  scene manifest. Our simulators never showed it because the only runtime was
  **iOS 26.5**, which just logs "`UIScene` lifecycle will soon be required". The
  iOS 27.2 runtime is now installed, and on it the old `main` crashed on an iPad
  Air 11 M3 (= iPad15,3) and an iPhone 17 Pro with the same frames.
  Fix: `UIApplicationSceneManifest` (one scene, storyboard `Main`) plus
  `SceneDelegate.swift`, which forwards URL opens (cold start via
  `connectionOptions`, and while running) and universal links to
  `ApplicationDelegateProxy`. Capacitor 8.5 ships a `SceneDelegateProxy`; we are
  on 8.1, so the fix uses the app-level proxy (see "Open work").
  **Seen on iOS 27.2, iPad and iPhone:** cold launch; `#/u/retrodemo` at cold
  start and while running; the expired-link toast; background → resume
  (`appStateChange` false → true); status bar; one bridge per launch. With
  Supabase back, the cold-start link showed `retrodemo`'s live page.
- **2026-12-10, Supabase was paused** (`INACTIVE`; its hostname stopped
  resolving on 2026-12-04) although the daily pings passed through 2026-12-03,
  so the keep-awake ping no longer guarantees it. Pings failed 12-04 to 12-10.
  You restored it the same day; why it paused is not known.
- **2026-11-03:** the keep-awake job now commits when the repo has been quiet
  for 45 days (`24e692b`); a manual run with `idle_days=0` pushed `d023f18`,
  proving it. Daily pings 10-28 to 11-03 all passed, 19:20–23:10 UTC.
- **2026-10-28:** public entries now show their song and mood (`bfd1f18`).
  The public page had dropped both although `get_public_profile` returns them.
  The song is a one-line link ("♫ title ↗") on the left of the report row, so
  it adds no height; the mood joins the date band. Seen signed out on the Pro
  and SE on `retrodemo`'s "my first entry!!", and live on the site. **YouTube
  playback now seen:** a tap opens the in-app Safari sheet and the video
  autoplays muted. The reviewed app still lacks this; it ships in the next build.
- **2026-10-28:** the keep-awake ping ran and passed — GitHub fired the 15:17
  UTC schedule at 20:21, so expect scheduled runs hours late.
- **2026-10-27:** `.github/workflows/keep-supabase-awake.yml` (`2ac10bc`) —
  one anonymous REST read a day; the first run on GitHub passed.
- **2026-10-22, App Store Connect:** filled in with you. Every answer (privacy
  labels, age rating 13+ by override, category, copyright, content rights,
  screenshots at 1206 × 2622) is recorded in `docs/app-store-submission-guide.md`
  Parts 2–4 and 6.
- **2026-10-22, site:** the privacy page says the data is stored in the US
  (`e6f4482`); the terms page credits the four CC BY 4.0 avatar styles (section
  8, `7fd3229`). Both checked live.
- **2026-10-22, app:** the avatar picker no longer offers "Glass", which
  DiceBear 7.x answers 404 (`7fd3229`, seen on the 17e, editor closed unsaved).
  A private chapter whose last entry is deleted or moved out drops out of
  `private_chapters` (`1242015`, seen on the 17e with a fixture you approved,
  prod re-diffed clean).
- **2026-10-22, builds:** 1.0 (1) and 1.0 (2) uploaded. The team has no
  registered devices, so the archive is built unsigned and the App Store export
  signs it (guide Part 1).
- Earlier on 2026-10-22: findings 113–117 fixed (reactions honour blocks;
  `toggle_user_block` unblock-only; one toast per double tap; logout offline
  message; named rate limits) and the four open simulator checks passed —
  details in the audit plan.

Still not seen: the offline banner (real device). The new email footer has not
been seen in an inbox.

**Desktop-only UI** (the sidebar, the chapter header's make public/private button,
hover states) is checked on the dev server at 1280 (`resize_window`). You sign in
in the browser pane first, since an agent can't, and that session expired within
two days last time. A hover can be read back with the pane's `hover` action, then
`getComputedStyle`.

Store shots: originals (1320 × 2868) in `store-assets/screenshots/`, uploaded
copies (1206 × 2622) in `store-assets/screenshots/1206x2622/`, both gitignored.
All six are brand-free; 06 is `rainbowpudding`, whose display name "Yes" is your
placeholder — a shot reads "Hi, Yes!", so recapture if you rename it.
`retrodemo`'s password lives only in App Store Connect and your password manager.

## Where the project is

Web app and backend are live at https://retrowaveblog.com. The iOS app was
rejected (1.0 (2), launch crash) and the fix is waiting to be resubmitted as
1.0 (4). `docs/app-store-submission-guide.md` is the source of truth for the
store side.

- **Signing** (2026-10-22): your Apple ID is in Xcode, team `VUHVZ7V5M8`
  (paid, Individual) is set on the App target, and an Apple Distribution
  certificate exists. The team has **no registered devices**, so a normal
  archive fails; archive unsigned and let the export sign (guide Part 1).
- **Supabase free plan.** It paused around 2026-12-04 despite the daily
  `keep-supabase-awake` ping (green through 12-03) — the ping is not enough.
  Watch the workflow: a run that fails with `Could not resolve host` means
  paused. Restore from the dashboard within **90 days** of pausing. The job
  also pushes an empty commit after 45 quiet days so GitHub keeps the schedule.
- **Can lapse:** the Apple Developer Program (yearly; renewal date at
  developer.apple.com → Account → Membership); Apple's license agreement
  updates (they block signing until accepted). The domain is registered at
  Cloudflare until 2029-07-13.
- iOS deployment target 16.4 (the CSS needs it). Capacitor 8.6.3, UIScene
  lifecycle since build 3.
- **CI green, 420 tests across 49 files.** `npm run check` = CI.
- Pushing to `main` deploys the site (Cloudflare Workers).

## Prod state worth knowing (checked by query)

- 2026-10-27: 9 auth users, 9 profiles, 11 entries, 1 reaction, 0 blocks,
  2 reports (0 open), no profile with a private chapter, every `avatar_url` null
  (as of 2026-10-22).
- Every migration is applied: through `20261022010000` pasted by you, then
  `20261216000000` and `20261219000000` through the Management API.
- `get_blocked_users` (`20261017000000`): SECURITY DEFINER, authenticated only;
  returns names only while the blocked page is public, because a post's owner can
  read reactors' ids. That is safe only because nothing blocks a raw id:
  `toggle_user_block` is unblock-only (`20261022010000`, finding 115) and clients
  cannot insert into `user_blocks` (`20261216000000`, finding 118); blocks come
  only from `block_user_by_username`. Privacy smoke check 10 asserts the latter.
  Any new "show another user's name" needs the same gate.
- Helper EXECUTE (`20261008000000`): `recent_reaction_count` and
  `recent_post_count` — authenticated only, and since `20261016000000` they
  count only the caller (`p_user = auth.uid()`); `is_blocked_pair` —
  service_role only; since `20261022000000` its one caller is `can_react_to_post`
  (SECURITY DEFINER, authenticated only), which the reactions INSERT policy calls.
- RLS (`20261007000000`): `profiles` INSERT is own-profile only; the `posts`
  limit (10/hour, RESTRICTIVE) counts through SECURITY DEFINER
  `recent_post_count`. Anonymous sign-ins are off.
- **Before User Created hook is ON** → `public.hook_before_user_created`. Never
  drop or rename that function while it is on — every sign-up fails.
- Auth email: 30/hour project-wide, no captcha, Resend free plan — deliberate
  until abuse or volume. Six templates live and equal to the repo, pushed
  2026-10-20 (`node supabase/templates/build.mjs --push`; read back through
  `/v1/projects/<ref>/config/auth`).
- Edge functions: all three live versions equal the repo, deployed 2026-12-19:
  `delete-account` v7, `notify-report` v11, `moderate-content` v13.
- Function EXECUTE (`20261219000000`, 2026-12-20): anon can call only
  `get_public_profile`, `is_username_available`, `report_public_post`,
  `is_post_publicly_visible` and the three trigger functions. Security advisor:
  21 `authenticated_security_definer_function_executable` WARNs are by design
  (signed-in RPCs); leaked-password protection off (Pro plan); `content_reports`
  has RLS and no policy on purpose. Performance advisor: 13 unused indexes and 2
  unindexed foreign keys, INFO only at this size.
- How usernames, renames, tombstones, terms and first-run setup work:
  `gotchas.md` → "Supabase and RPCs" and "Auth and email".

## Open work, smaller

- Left as is: finding 52 (SE feed slot); SE max-text composer can scroll the
  field away. Ban not implemented (restore finding 43's sentence only if built).
- Never exercised: a long feed. (YouTube playback was seen 2026-10-28 from the
  public page; the feed's thumbnail card uses the same `openUrl`.)
- Accessibility label in App Store Connect: only Reduced Motion and Sufficient
  Contrast are claimable today. **Larger Text is not**, by design: Apple asks for
  200% and `lib/dynamic-type.ts` caps the root scale at 1.3× (`MAX_SCALE`,
  where the layouts stop truncating; checked 2026-10-28, no device test needed).
  Claiming it means raising the cap and reworking every layout that truncates —
  a 1.0.1+ project. VoiceOver needs a full manual pass.
- **Capacitor 9 — not done; 8.x is fine.** It boots from a SwiftUI `App`
  struct: new `App.swift` + `CapacitorView.swift`, `AppDelegate` becomes a
  `@UIApplicationDelegateAdaptor` (drop `@UIApplicationMain`), `SceneDelegate`
  is emptied, `Main.storyboard` deleted, the scene manifest cut to
  `UIApplicationSupportsMultipleScenes`. SPM compiles Capacitor from
  `node_modules/@capacitor/ios` instead of `capacitor-swift-pm` binaries (slower
  first build). Needs Node 24+, Xcode 27, iOS 16.0 (all met) and 9.x of every
  plugin. `npx cap migrate` does most of it (capacitorjs.com/docs/updating/9-0).
  A task of its own, re-verified on 27.2 like the 8.6.3 bump.

## Waiting for you

- Attaching 1.0 (4) and the resubmission — "Next".
- Prod writes (SQL, dashboard switches) — you paste/flip, the agent verifies
  read-only; email template pushes work from here (with your OK).
- Real-device only: offline banner, and finding 82 (background >1h, Airplane
  Mode, reopen — no "session expired").
- Signing in: an agent cannot authenticate; sign in and say which account.

## Accounts

| Account                                          | Use                                                                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `ldonald234`                                     | **Test data.** cottage-core, 2 entries incl. the overflow fixture — keep it                                   |
| `ldonald0234`                                    | **Admin — the only one.** emo-dark, reaches `ModerationView`                                                  |
| `retrodemo` (`appreview@retrowaveblog.com`)      | App Review demo, 3 public entries, emo-dark. **Never a fixture; don't touch while in review**                 |
| `codex-qa-24e3a82f`                              | Public page, classic-xanga (light public fixture)                                                             |
| `blankslate`, `ldonald234_xanga`                 | 1 entry each (2026-10-18) — no longer `EmptyState` fixtures                                                   |
| `rainbowpudding` (`nonoabc2345@gmail.com`)       | Zero posts, display name "Yes"; **screenshot 06** account. Don't post from it                                 |
| `rainbowpudding1` (`nonoabc2345+hook@gmail.com`) | Zero posts, display name "Yes" — the one empty account free to use as a fixture                               |
| `simrenamed` (a `nonoabc2345+…` address)         | Throwaway (2026-10-22): private, 0 entries, display name "s"; rename-locked to 2026-11-21, `whatsup` reserved |

Gmail `+` addresses reach the same inbox and count as new accounts.

## Simulators

Three runtimes now: **iOS 26.5** (the original six iPhones and the iPads),
**iOS 27.2** (downloaded 2026-12-10) and **iOS 27.3** (24C64, downloaded
2026-12-15 after Xcode updated to 27.3). Anything about launch or lifecycle must
be checked on the newest — 26.5 hides the crash Apple saw. 27.3 also created
default devices (iPhone 18 Pro, 18 Pro Max, Duo…), unused. Sessions live in
`UserDefaults` and survive reboots and in-place installs; boot first and
re-check the installed build. All were shut down at the end of 2026-12-20.

| Simulator                  | Runtime | Build                          | Session      |
| -------------------------- | ------- | ------------------------------ | ------------ |
| iPhone 17 Pro Max          | 26.5    | `258335f` (Debug)              | signed out   |
| iPhone 17 Pro              | 26.5    | `258335f` (Debug)              | `ldonald234` |
| iPhone 17                  | 26.5    | `258335f` (Debug)              | signed out   |
| iPhone Air                 | 26.5    | `258335f` (Debug)              | signed out   |
| iPhone 17e                 | 26.5    | `258335f` (Debug)              | `ldonald234` |
| iPhone SE (3rd generation) | 26.5    | `258335f` (Debug)              | signed out   |
| iPad (A16)                 | 26.5    | `258335f` (Debug)              | signed out   |
| iPhone 17 Pro (iOS 27.2)   | 27.2    | `258335f` (Debug)              | `ldonald234` |
| iPad Air 11 M3 (iOS 27.2)  | 27.2    | `258335f` (Debug) — = iPad15,3 | signed out   |
| iPhone 17 Pro (iOS 27.3)   | 27.3    | `258335f` (Debug)              | signed out   |
| iPad Air 11 M3 (iOS 27.3)  | 27.3    | `258335f` (Debug) — = iPad15,3 | `ldonald234` |

"Scene fix (Debug)" is `2223156`'s code built before the bump to 3; "Cap 8.6.3
(Debug)" is the Capacitor 8.6.3 commit, build 3; "`f478a9f` (Debug)" adds both
iPad fixes on top of it (web bundle `index-CK2fTV8H.js`); "`ad2b270` (Debug)"
adds the iPadOS 27.3 bottom-buttons fix (same bundle); "`855c22c` (Debug)" is
that code as build 4; "`04a912d` (Debug)" is build 4 plus the copy change
(bundle `index-DAWMgj8F.js`, CFBundleVersion still 4). "`cb2e15b` (Debug)" adds findings 119–120 (bundle `index-Dhtrq7pq.js`); "`258335f` (Debug)" adds findings 121–125 (bundle `index-BwO5KFY-.js`, installed in place on all eleven 2026-12-20; only the two iPhone 17 Pros on 27.x were opened after, with their sessions as listed). The 27.3 iPad shows the enlarge/rotate buttons; the 27.2
one does not.
The Pro Max kept the build App Review saw (`7fd3229`) until 2026-12-16, when
the user had it updated; it opened signed out — no `retrodemo` session was stored,
though its August data survived the install. The Pro Max
on 26.5 cannot reproduce Apple's crash; install a build on a 27.2 device for
that. Simulator.app is not installed in this Xcode, yet the software keyboard
appears if you boot with `simctl` and tap through the simulator tool without
attaching its panel, or after `detach` (seen 2026-12-12 on 27.2 and 26.5; the gotchas bullet that
says Simulator.app is required predates this). On the 17e, the ⚙ icon opens
Settings (export, **delete account**); the 👤 icon opens the profile editor.
`simctl openurl` raises "Open in “My Journal”?" — tap Open (centre of the
alert) through the simulator panel, which needs your access grant.

## Traps that cost a session

- **Never `supabase db push`**; never trust a migration as prod — query it.
- The keychain "Supabase CLI" prompt blocks prod queries until you click Allow
  ("Always Allow" stops it repeating per query). It can sit hidden behind other
  windows, and unanswered it times out into an empty token — check `${#TOKEN}`.
- Build replacement SQL functions from prod's live body; keep them ASCII.
- Tap delivery ~1-in-3 and late — screenshot after each tap; swipes are reliable.
  Screenshot pixels are not tap points.
- Ask before each prod write; approval for one test does not cover the next.
- A late tap near a card's reaction row writes a reaction to prod. After a device
  test, check `post_reactions` as well as the rows you meant to touch.
- `simctl io … screenshot` cannot write into the project folder — capture to the
  scratchpad and `cp`. `store-assets/` is gitignored.
- Every return to the app refetches the profile (`SIGNED_IN`) — anything keyed on
  the `profile` object sees it.
- In the browser pane, a local `public/*.html` opens as a `data:` URL — never
  return `location.href` from `javascript_tool` there; it echoes the whole page.
- **A new Xcode does not install a new simulator runtime.** Check
  `xcrun simctl runtime list` before every release build.
