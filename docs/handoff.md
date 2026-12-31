# Handoff — current state

**This is a living document. Overwrite it; do not append.** State, open work and
pointers only — lessons live in `.claude/docs/gotchas.md`, history in
`docs/audit/ui-audit-plan.md`. Keep it short: every session reads it.

Last rewritten 2026-12-31. In short:

- **App Review rejected 1.0 (2)** for a launch crash on iPadOS 27.2. Fixed.
  **Send 1.0 (6)**: uploaded 2026-12-29 from `0b89c07`, not yet attached or
  resubmitted (step 1). Don't attach 1.0 (5): it works, but a
  second tap on the status ✕ can log a phone out and Markdown can hide a word from the
  filter. Never attach 1.0 (3); 1.0 (4) lacks the in-app privacy link.
- **The web is one feature ahead of build 6:** it has "link a post"
  (`index-m8EyPeZy.js`); build 6 is `index-RPISsk2N.js`, everything up to finding 204.
  Build 5 stops at 193.
- **The code audit you asked for is done** (findings 144–153, all live). What it
  left open is under "Last done".
- **The live database changes were tried with build 4** (2026-12-28, step 3 below).
- **One follow-up from the earlier audits** — step 4 below.
- **"link a post" is live on the web** (2026-12-31). The iPhone app gets it with build 7.
  What was tried and what was not: "Last done".
- Published code is clean and CI is green (653 tests, 70 files); Supabase was
  `ACTIVE_HEALTHY` on 2026-12-31.
- Mood art is on hold (your call, 2026-09-30) — don't raise it.

---

## Next — in this order

1. **App Store Connect — you do this.** Once Apple emails that 1.0 (6) has
   processed (it then shows under TestFlight and the version's Build section), attach **6** to
   version 1.0, send the reply below in Resolution Center, paste the App Review notes
   again from the guide (Part 5; the old ones said every public entry is moderated, on
   the server too), and resubmit. You submit; an agent doesn't. If a Missing Compliance
   prompt appears, the answer is no non-exempt encryption (already
   `ITSAppUsesNonExemptEncryption` NO).
2. **Before resubmitting, two checks for the reviewer's `retrodemo` account.**
   - Supabase is still `ACTIVE_HEALTHY` (an agent can check). It was on 2026-12-31, with
     auth, database, API and pooler healthy too, but it paused once this month: check
     again if days have passed.
   - **You sign in as `retrodemo` once, with the exact email and password in the review
     notes.** The last sign-in was 2026-10-22, so the password is untested since then,
     and an agent can't test it. The account itself is fine (read from prod
     2026-12-31: email confirmed, not banned, 3 entries). Only sign in; change nothing.
3. **Done 2026-12-28: the writes the December database changes touched.** Tried on
   the live site with build 4's own web code (`index-CK2fTV8H.js`) on 27.2 and 27.3
   iPhone simulators, each step compared with a snapshot of the live rows: a new
   private entry, an edit, a reaction on and off, an entry delete, and an account
   deletion (`rainbowpudding1`, now gone; the function logged no email error, but
   the farewell email was not seen in an inbox). Nothing else changed.
   Seen on build 4 only: after a delete, the next card covers the bottom of the one
   above. That is finding 135, fixed on the web and in the next build.
4. **After the App Review ends: a backup, then the Postgres update.** The security
   audit's findings are all fixed (137–139, 141–143). What is left needs you:
   Supabase makes **no backups** on the free plan, and Postgres 17.6 can go to
   17.12, about an hour offline by its estimate, with a collation reindex to do.
   A data-only copy was made on 2026-12-22 (no logins, so not a full restore; see
   the memory note `prod-data-backup`). Before the update make a fresh one plus a
   full dump, and don't start while a reviewer needs `retrodemo`.

**Build 6, uploaded** 2026-12-29 15:30 (`xcodebuild -exportArchive`, `destination`
`upload`, log said "Upload succeeded."):
`~/Library/Developer/Xcode/Archives/2026-12-29/App 2026-12-29 1.0 (6).xcarchive`, with
the signed `export-1.0-6/App.ipa` beside it (Apple Distribution VUHVZ7V5M8, signature
valid, `get-task-allow` false, Xcode 27.3, iOS 27.3 SDK). Against build 5's package only the build
number and the web code differ (the native code is the same, byte for byte, once the
signature is off), and the web code was the live site's that day, file for file. A Debug build
of the same commit opens on iPhone 17 Pro and iPad Air on iOS 27.2 and 27.3, and on
the seven 26.5 simulators. Deep links were last tried on build 4; nothing native has changed since. Recipe: guide
Part 1. Build 6 is now used: **any later upload needs `CURRENT_PROJECT_VERSION` 7.**
Build 5 is in `Archives/2026-12-28/`, uploaded that day.
Ignore `Archives/2026-12-15/` (builds 3 and 4, both uploaded) and
`Archives/2026-12-10/` (Capacitor 8.1, GHSA-rvm3-566m-v7fv).

**Resolution Center reply (draft — edit freely):**

> Hello, and thank you for the crash logs.
>
> The app was terminated at launch on iPadOS 27.2 because it had not yet adopted
> the UIScene lifecycle, which iOS 27 requires of apps built with its SDK. Build
> 1.0 (6) adopts it. We reproduced the crash with the previous build on iPadOS
> 27.2 and iOS 27.2, and confirmed that 1.0 (6) launches normally on both,
> and on iPadOS and iOS 27.3.
>
> Build 1.0 (6) is attached to this submission. It also links the privacy policy, the
> terms and support in Settings. The demo account in the review notes is unchanged.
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

Only what still matters. History: the audit plan (by finding number) and `git log`.

- **2026-12-31, "link a post"** (`ba6820e`, `dcc8443`, live on the web; app code only). A
  button under the writing box links to a photo or post on another site, and pasted
  addresses are tappable in the writer's own journal. Public pages show the words, then
  the address as plain text. Photos themselves stay out (moderation, storage).
  - Tried on a mock backend, in Chrome 156 and in a copy of the app on the 27.3 iPhone 17
    Pro with the software keyboard: opening and closing the form, linking a selected
    word, save and cancel stopping on an un-added link, saving, the feed. In Chrome only:
    bold kept, a triple-clicked line, changing a link, Escape in the preview, a bad
    address, the public page. Tapping the link was tried on the iPhone only.
  - **Not tried:** signed in on the live site, VoiceOver, and the fixed version on an SE.

- **2026-12-29, a code review of the six fixes below → findings 194–204** (`d2a5f8a`,
  live; app code only). Tried on the mock backend: the public page, a lost save
  and the drafts in the browser, the top row on the SE simulator.
  - **Not tried:** VoiceOver, and the signed-in parts on the live site (the public
    page was opened there).
  - **Look out for:** the feed no longer hides `<tags>` or reads `[a][1]` links, so an
    older entry that used them now shows them as typed.

- **2026-12-28, six fixes from a UX review → findings 188–193** (`2764b1f`, `d0873a6`, live; app code only). Tried on a mock backend and signed in on the 27.2
  iPhone 17 Pro, which is where the draft question and status box were seen.
  - **From the same review, not built:** writing prompts and "on this day". Neither
    needs moderation or storage.
  - The merged top row fits at the largest text size, on the SE too.

- **2026-12-28, "ur" and unused code → findings 186 and 187** (`541313f`, live; app
  code only). App text says "ur", never "your": your call, don't raise it again. Tried
  signed in on the 27.2 iPhone 17 Pro.
  - **Kept on purpose:** the `VITE_SUPABASE_ANON_KEY` fallback. Both names build the
    same file, so check which one Cloudflare's build settings use before removing
    it: a wrong guess takes the site down.
  - **Not seen on screen:** the new empty-journal, draft-notice, theme-hint and
    avatar-box lines.

- **2026-12-27, a review of this week's work and the `/mobile` audit → findings
  171–185** (`b4b9e6b`, live; app code only). The box being typed in stays above the
  keyboard on the SE and at the largest text, messages show above the keyboard, and
  the composer puts the writing right after the title. A profile save or new entry
  that gets no answer is looked up instead of called failed, and a different account
  signing in never sees the last one's open entry. Tried on SE, 17e and Pro Max
  simulators with the mock backend. How the keyboard part works: gotchas,
  `--typing-room`.
  - **Not tried:** a real iPhone, VoiceOver, and the Pro Max with the full keyboard.
  - **Left as is:** on the SE, tapping a low line of a long entry shows the cursor
    at the first key pressed, not on the tap.

- **2026-12-27, the `/frontend` audit → findings 163–170** (`73061dd`, live; app
  code only). Contrast at rest passed on every screen seen, in all 8 themes; the one
  contrast failure was a hover.
  - **Not looked at:** first-run setup, the age gate, moderation, YouTube cards, and
    hovers other than Home and settings.
  - **Left as is:** phones show two solid "new entry" buttons, in the header and
    floating.

- **2026-12-27, the composer's time limit → finding 162** (`5efddb0`, live; app
  code only). A stalled save gives up after 15 seconds a step (a public entry has
  three) and keeps the draft; trying again does not post a new entry twice. Tried on
  the mock backend, not on the live site. How it works: gotchas, "A new entry that
  got no answer may have been saved".
  - **Left as is:** two rare double posts. The first save can reach the server only
    after the second try has looked for it, and a restored draft changed in a
    reopened composer counts as a new entry, so it never overwrites another one.

- **2026-12-27, Escape and the dialogs → findings 160 and 161** (`1c643dd`, live;
  app code only). Escape works after a failed save, and the delete-entry, block and
  delete-account dialogs give up on a stalled connection. Tried on the mock backend,
  not on the live site.
  - **Left as is:** if the connection stalls just as a deleted account is signed
    out, the farewell shows but the old journal can stay on screen for a while.

- **2026-12-27, review of 157 → findings 158 and 159** (`bda6907`, live; app code
  only). Turning the page on refuses words the AI never looked at, the check covers
  a chapter opened on another device meanwhile and names an entry it cannot look
  at, and a stalled save unlocks its screen after 15s.
  - **Checked by tests only,** not on screen: the status box and the username check
    on a stalled connection, and "checked 20 of 30 entries".
  - **Decided:** every entry being opened is checked, though the page lists the
    newest 50; `privacy.html` says so.

- **2026-12-26, review of the moderation work → finding 157** (`e93096f`, live, with
  `20261226000000` and `notify-report` v17). Opening a chapter can be stopped. That
  and turning the page on refuse what the AI never looked at, and read what is
  public fresh. Page reports keep a copy of the page's words. The database part was
  rehearsed on prod in a block that rolls back; the screens were tried on the mock
  backend, in a browser and on an iPhone 17 Pro simulator.
  - **Tried on prod** the same day: a signed-out report on `codex-qa-24e3a82f`'s page
    saved its copy of the words, the email arrived, and you
    dismissed it on the reports screen.
  - **Not tried:** opening a chapter or turning a page on at the live site.
  - **Left as is:** the mood is shown in reports but the database still accepts
    any text there; a fixed list would need a migration with every new mood.

- **2026-12-24, moderation → findings 154–156** (`d716358`, live, with
  `20261224000000` and `notify-report` v16). A hide now holds until you lift it
  ("hidden right now" on the reports screen), a public page can be reported and
  hidden, and the AI check covers a chapter being opened and a public page's text.
  The database part was rehearsed on prod in a block that rolls back; the screens
  were tried on the mock backend, and the page's report dialog opened on prod.
  - **Tried on prod** the same day: a signed-out report on `codex-qa-24e3a82f`'s page
    was saved, Resend accepted its email, and you dismissed it on the reports screen.
  - **Not tried:** hiding and lifting on the live site, and any of it on a device.
  - **Left as is:** the AI check is asked for by the app, not enforced by the
    database; it lets text through, silently, when OpenAI is down; a hidden author
    can paste the text into a new entry (hide the page to stop that).

- **2026-12-23 and 24, code audit → findings 144–153** (`ec43bc8`..`c448290`, live;
  `moderate-content` v16). The three you would have noticed: a failed profile
  refresh let the editor save blanks over the profile (144); a profile that could
  not load took 22s to say so, now about 1s (152); opened offline after an hour
  away, the app loaded for 50s and then looked signed out. It now says "cant
  connect rn" after 4s and opens by itself once back online (153).
  - **Not tried:** a real public entry through the new server check on the live
    site, and 153 on a physical iPhone.
- **2026-12-22 and 23, security** (findings 137–143, live), then off Supabase's
  legacy keys (`e437290`). What it left in force is under "Prod state".
- **2026-12-21, visual audit** (findings 126–136, live). **Not looked at:** intro
  slides 2–4, first-run setup, the report dialog, hover states. **Not exercised on
  prod**, where no journal is big enough: the entry count over 20, and search
  inside an entry over 500 characters.
- **2026-12-20, code audit** (findings 121–125, live). **Skipped by you:** the
  moderation messages' corporate voice, and "sign in 2 continue ur journey". **Not
  done:** the React Compiler (optional).
- **Your call, 2026-12-15:** the 2005 theme beats "looks AI-made" — sparkles,
  emoji, pastels and boxes stay.
- `npm audit` is 0 (`5f2993a`); drop the `tar` override in `package.json` once a
  Capacitor CLI release takes tar 8.
- App Store Connect was filled in with you on 2026-10-22; every answer is in
  `docs/app-store-submission-guide.md` Parts 2–4 and 6.

**To see a failure or a big journal without prod or a sign-in**, use the mock
backend, in the browser or in a copy of the app beside the real one:
`gotchas.md` → "Simulator and verification".

Still not seen: the offline banner (real device). The new email footer has not
been seen in an inbox.

**Desktop-only UI** (the sidebar, the chapter header's make public/private button,
hover states) is checked on the dev server at 1280 (`resize_window`), either on
the mock backend or signed in by you in the browser pane, since an agent
can't; that session expired within two days last time. A hover can be read back with the pane's `hover` action, then
`getComputedStyle`.

Store shots: originals (1320 × 2868) in `store-assets/screenshots/`, uploaded
copies (1206 × 2622) in `store-assets/screenshots/1206x2622/`, both gitignored.
All six are brand-free; 06 is `rainbowpudding`, whose display name "Yes" is your
placeholder. **Two shots show older screens** (seen 2026-12-28): 03 has the title as
required and the writing box last, and 06 has the "Hi, Yes!" row that phones no longer
show. Recapture both when you next sign in to those accounts (guide Part 6).
`retrodemo`'s password lives only in App Store Connect and your password manager.

## Where the project is

Web app and backend are live at https://retrowaveblog.com. The iOS app was
rejected (1.0 (2), launch crash) and the fix is waiting to be resubmitted as
1.0 (6). `docs/app-store-submission-guide.md` is the source of truth for the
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
- `npm run check` = CI; lint is type-aware.
- Pushing to `main` deploys the site (Cloudflare Workers).
  It also runs the Supabase GitHub integration against prod, which does nothing
  while `db.migrations.enabled` is false (`gotchas.md` → "Supabase and RPCs").

## Prod state worth knowing (checked by query)

- 2026-12-28: 8 auth users, 8 profiles, 12 entries, 1 reaction, 0 blocks,
  4 reports, none open (one is `reviewed`: `retrodemo`'s entry, hidden 2026-09-03 and
  public again before hides held; it is not locked). On 2026-10-22 no profile had a private chapter and every
  `avatar_url` was null.
- Every migration is applied: through `20261022010000` pasted by you, then
  `20261216000000`, `20261219000000`, `20261221000000`, `20261222000000` and
  `20261222010000` and `20261224000000` through the Management API.
- **API keys (2026-12-23):** only the new `sb_publishable_` / `sb_secret_` keys
  work. The legacy `anon` / `service_role` keys are off and the HS256 signing key
  is revoked: leave both that way. Sign-ins are signed with ES256. How to use the
  new keys: `gotchas.md` → "Supabase and RPCs".
- Clients can write only named columns of `posts` and `post_reactions`
  (`20261221000000`): **a new column the app writes needs a grant.** `profiles`
  INSERT is by column too, and `avatar_url` takes only DiceBear (`20261222000000`).
- SSL is enforced for direct database connections, and GitHub's Dependabot alerts
  are on (both 2026-12-22). None are open: `plist` and `semver`, both in the
  Capacitor CLI, were auto-dismissed as development-only.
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
- Edge functions: all three equal the repo, compared 2026-12-24: `delete-account` v9,
  `moderate-content` v16; and `notify-report` v17 (deployed 2026-12-26 from `e93096f`).
- SECURITY DEFINER EXECUTE (`20261219000000`, 2026-12-20): anon can call only
  `get_public_profile`, `is_username_available`, `report_public_post`,
  `report_public_profile`,
  `is_post_publicly_visible` and the three trigger functions. Security advisor:
  21 `authenticated_security_definer_function_executable` WARNs are by design
  (signed-in RPCs); leaked-password protection off (Pro plan); `content_reports`
  has RLS and no policy on purpose. Performance advisor: 13 unused indexes and 2
  unindexed foreign keys, INFO only at this size.
- How usernames, renames, tombstones, terms and first-run setup work:
  `gotchas.md` → "Supabase and RPCs" and "Auth and email".

## Open work, smaller

- Left as is: finding 52 (SE feed slot). Ban not implemented (restore finding 43's sentence only if built);
  hiding a page is the nearest thing.
- **Cloudflare adds its analytics script to the live pages** (seen in the console
  2026-12-28). The site's content policy blocks it, so nothing is collected and
  "no analytics" stays true. Turning Web Analytics off for the site in the
  Cloudflare dashboard removes the console error; that switch is yours. Never
  allow the script in `public/_headers`.
- YouTube playback was seen 2026-10-28 from the public page; the feed's thumbnail
  card uses the same `openUrl`.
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

- Signing in as `retrodemo` once, then attaching 1.0 (6) and the resubmission — "Next".
- Prod writes (SQL, dashboard switches) — you paste/flip, the agent verifies
  read-only; email template pushes work from here (with your OK).
- Real-device only: the offline banner, and findings 82 and 153 together. Leave the
  app closed for over an hour, turn on Airplane Mode, open it: "cant connect rn",
  never "session expired" or the intro; back online, the journal opens. 153 needs
  a build newer than 1.0 (4).
- Signing in: an agent cannot authenticate; sign in and say which account.

## Accounts

| Account                                     | Use                                                                                           |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `ldonald234`                                | **Test data.** cottage-core, 2 entries incl. the overflow fixture — keep it                   |
| `ldonald0234`                               | **Admin — the only one.** emo-dark, reaches `ModerationView`                                  |
| `retrodemo` (`appreview@retrowaveblog.com`) | App Review demo, 3 public entries, emo-dark. **Never a fixture; don't touch while in review** |
| `codex-qa-24e3a82f`                         | Public page, classic-xanga (light public fixture)                                             |
| `blankslate`, `ldonald234_xanga`            | 1 entry each (2026-10-18) — no longer `EmptyState` fixtures                                   |
| `rainbowpudding` (`nonoabc2345@gmail.com`)  | Zero posts, display name "Yes"; **screenshot 06** account. Don't post from it                 |
| `simrenamed` (a `nonoabc2345+…` address)    | Throwaway (2026-10-22): private, 0 entries, display name "s"; `whatsup` reserved              |

`rainbowpudding1` was deleted on 2026-12-28 as a test; `simrenamed` is the empty
account left to use as a fixture.

Gmail `+` addresses reach the same inbox and count as new accounts.

## Simulators

Three runtimes now: **iOS 26.5** (the original six iPhones and the iPads),
**iOS 27.2** (downloaded 2026-12-10) and **iOS 27.3** (24C64, downloaded
2026-12-15 after Xcode updated to 27.3). Anything about launch or lifecycle must
be checked on the newest — 26.5 hides the crash Apple saw. 27.3 also created
default devices (iPhone 18 Pro, 18 Pro Max, Duo…), unused. Sessions live in
`UserDefaults` and survive reboots and in-place installs; boot first and
re-check the installed build. All eleven were updated in place, read back and shut
down 2026-12-31.

| Simulator                  | Runtime | Build                          | Session      |
| -------------------------- | ------- | ------------------------------ | ------------ |
| iPhone 17 Pro Max          | 26.5    | `dcc8443` (Debug)              | signed out   |
| iPhone 17 Pro              | 26.5    | `dcc8443` (Debug)              | `ldonald234` |
| iPhone 17                  | 26.5    | `dcc8443` (Debug)              | signed out   |
| iPhone Air                 | 26.5    | `dcc8443` (Debug)              | signed out   |
| iPhone 17e                 | 26.5    | `dcc8443` (Debug)              | `ldonald234` |
| iPhone SE (3rd generation) | 26.5    | `dcc8443` (Debug)              | signed out   |
| iPad (A16)                 | 26.5    | `dcc8443` (Debug)              | signed out   |
| iPhone 17 Pro (iOS 27.2)   | 27.2    | `dcc8443` (Debug)              | `ldonald234` |
| iPad Air 11 M3 (iOS 27.2)  | 27.2    | `dcc8443` (Debug) — = iPad15,3 | signed out   |
| iPhone 17 Pro (iOS 27.3)   | 27.3    | `dcc8443` (Debug)              | signed out   |
| iPad Air 11 M3 (iOS 27.3)  | 27.3    | `dcc8443` (Debug) — = iPad15,3 | `ldonald234` |

The `dcc8443` build is bundle `index-m8EyPeZy.js`, the live web code: build 6 plus "link
a post". Debug, and still CFBundleVersion 6, so tell it from the uploaded build by the
bundle name. All eleven were opened with it on 2026-12-31 and kept their sessions. Boot
**two at a time** at most and shut each down after: a pair took the load average past 300,
and a busy Mac leaves the splash up past 10 s and drops typed keys. The 27.x iPhones and
iPads are the slowest to leave it (up to about 25 s), so open those alone. **Look at the
picture before calling one opened:** the splash is still, so "two equal screenshots" passed
on it, and on the 27.x iPads the app is a small window on the wallpaper, which fooled a
check for a header.
Pick devices by UDID: names repeat across runtimes (27.2 and 27.3 each have
their own unused iPhone 17, 17e, Air and iPad A16).
The 27.3 iPad shows the enlarge/rotate buttons; the 27.2
one does not.
The Pro Max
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
  ("Always Allow" stops it repeating per query). Put a job's queries in one script
  that reads the token once, and run it in the background: that is one click. It can sit hidden behind other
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
