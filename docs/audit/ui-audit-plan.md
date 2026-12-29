# UI audit — phases, division of labour, coverage

A full pass over every surface and journey, run as `/frontend` and `/mobile`
together. This file is the checklist and the record: tick a cell only when that
surface has been **looked at on the simulator** under that lens.

---

## How the two skills divide

They are not different screens. They are **two questions asked of the same
screenshot**, and a surface is not done until both have been asked.

|           | `/frontend` — _what should it look like_                                  | `/mobile` — _does it work on the device_               |
| --------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| Colour    | every value from a token; contrast ≥4.5 on the surface it actually paints | —                                                      |
| Hierarchy | tiers by shape and accent area; is the primary action loudest             | does the hierarchy survive at 375pt with labels hidden |
| Copy      | voice (`u`, `ur`, `2`, tildes); plain English in `aria-label`             | does it truncate or wrap badly at 375pt                |
| Layout    | rhythm, redundancy, does information earn its space                       | 44pt targets, safe areas, keyboard, Dynamic Type       |
| Motion    | on-brand press/hover, spring not duration                                 | does it hold on device, not in the browser pane        |
| Platform  | —                                                                         | App Store guidelines, native bridge, offline           |

**Ordering rule:** `/mobile` first on any surface with input, because a keyboard
or a safe area can move everything and invalidate a `/frontend` judgement made
on a static screenshot. `/frontend` first where the surface is read-only.

**Escalation rule:** a `/frontend` finding that only appears at one width is a
`/mobile` finding. A `/mobile` finding whose fix is a colour or a tier is a
`/frontend` finding. File it where the fix lives, not where it was spotted.

**Standing questions for every surface** — the reasoning is in `/frontend`:
does the scale have a middle tier; does each style (bold, italic, underline)
encode one kind consistently; is it cramped; is anything grey that should carry
accent.

---

## Phase 0 — Rig

- [x] Simulator boots, `content_size` read and recorded for restoration
- [x] Status bar pinned to 9:41
- [x] Current build installed and signed in
- [x] Simulator.app open for real-keyboard tests (`ConnectHardwareKeyboard false`) —
      done 2026-08-17, when the composer was verified with the full software keyboard

## Phase 1 — Token sweep (no device needed)

- [x] Every text-on-surface pairing × 8 themes, including the auth gradient
- [x] Both chapter-chip badge states
- [x] Composited/translucent values re-checked against their real backdrop
- [x] No hardcoded hex or `rgba()` in components
- [x] Every variable present in all 8 themes; no orphans (43 then, 44 since
      `--title-font-bold-stroke`)

**Result:** 3 failures found and fixed (`d683a7a`). Sweep is clean.

## Phase 2 — Signed-out journey

| Surface                   | `/mobile` | `/frontend` | Notes                                       |
| ------------------------- | --------- | ----------- | ------------------------------------------- |
| Onboarding, 4 slides      | [x]       | [x]         | Also at max Dynamic Type; SE 45–49          |
| Auth — sign up            | [x]       | [x]         | `cc3fed1` — form moved onto --card-bg       |
| Auth — sign in            | [x]       | [x]         | Control tiers settled; no grey (2026-09-16) |
| Age verification          | [ ]       | [ ]         | Never rendered                              |
| Public profile as visitor | [x]       | [x]         | Also on the SE                              |
| Report dialog             | [x]       | [x]         | Rendered + submitted; finding 43            |

## Phase 3 — First run

- [x] Signup → confirmation email → age gate → empty journal → first entry — SE, 2026-09-18, by the owner on the re-created `nonoabc2345`; the entry was public and `moderate-content` logged `POST 200` from the app
- [ ] Empty state with and without the floating button
- [ ] `NewPasswordModal` via a recovery link

## Phase 4 — Core loop

| Surface                          | `/mobile` | `/frontend` | Notes                                                                                         |
| -------------------------------- | --------- | ----------- | --------------------------------------------------------------------------------------------- |
| Feed with entries                | [x]       | [x]         | classic + emo-dark; SE; feed end clearance 59                                                 |
| Composer                         | [x]       | [x]         | keyboard up, draft autosave; SE at max text (51)                                              |
| Composer preview                 | [x]       | [x]         | markdown verified                                                                             |
| Entry detail                     | [x]       | [x]         |                                                                                               |
| Entry edit + ⋮ menu              | [x]       | [x]         |                                                                                               |
| Delete confirm (`ConfirmDialog`) | [ ]       | [ ]         | Never rendered for delete (the rename confirm was)                                            |
| Chapter chips + filter           | [x]       | [x]         |                                                                                               |
| Reactions (`ReactionBar`)        | [x]       | [ ]         | Exercised on device for finding 36 — insert, relaunch, delete. Not yet looked at as a surface |
| YouTube card                     | [ ]       | [ ]         | Never exercised                                                                               |
| Long entry / many entries        | [x]       | [x]         | 64 entries on a local mock backend, 2026-12-21 (findings 127, 135)                            |

## Phase 5 — Identity and settings

| Surface                         | `/mobile` | `/frontend` | Notes                                                         |
| ------------------------------- | --------- | ----------- | ------------------------------------------------------------- |
| Profile modal — profile tab     | [x]       | [x]         |                                                               |
| Profile modal — vibe tab        | [x]       | [x]         | theme picker; `/frontend` via Phase 7c                        |
| Profile modal — public page tab | [x]       | [x]         | `PublicPageSettings`; finding 27; SE, voice fixed (55)        |
| Avatar picker                   | [x]       | [x]         | 17e, 2026-10-01 — findings 86–88                              |
| Settings                        | [x]       | [x]         | emo-dark; SE                                                  |
| Export data                     | [x]       | [x]         | SE, 2026-09-18: share sheet, JSON matched prod, cache cleared |
| Delete account confirm          | [x]       | [x]         | SE, 2026-09-18, `nonoabc2345` deleted with approval — 60, 61  |

## Phase 6 — Public and social

- [ ] Publish a page, view it signed out, view it as another account
- [ ] Report an entry end to end — the dialog was submitted (Phase 2) and both
      moderation actions ran on real reports (Phase 7), but the `notify-report`
      email has not been confirmed received as part of one run
- [ ] Block from a public profile
- [ ] Private chapter excluded from the public page — **verified against prod's
      `get_public_profile` on 2026-09-16** (0 entries served, then 1 after the
      rename), but not yet looked at as a signed-out visitor on the simulator

## Phase 7 — Moderation — **complete**

- [x] `ModerationView` queue rendered and audited — `6b34d0d`
- [x] **dismiss** — end to end on a real report, `325afd0`; the component
      remounted and `admin_list_reports` returned zero rows from prod
- [x] Empty state `~ nothing to review ~`
- [x] **hide entry** — end to end: report → `actioned`, the entry's
      `is_private` → true, retrodemo's public count 3 → 2, finding 34's footnote
      correctly absent. The entry was restored to public so retrodemo keeps
      three; the report stays `actioned` as the record

`ModerationView` is reachable whenever the admin account is signed in: deep-link
`#/report/<any well-formed uuid>` — `focusReportId` only highlights a row.

## Phase 7b — Overflow: what a legal maximum does to the layout

Every field below is a value the app **accepts**, so each is reachable by a real
user. The question is never "does it wrap" but **what gets pushed off,
truncated, or overlapped when it does.** Truncation is only acceptable where the
full value is reachable somewhere else.

| Field    | Limit                  | Where it renders                                                   |
| -------- | ---------------------- | ------------------------------------------------------------------ |
| title    | 200 chars              | feed card, entry detail header, edit header, public page, og:title |
| content  | 50,000 chars           | feed excerpt (truncated at 300), entry detail, preview             |
| chapter  | 100 chars              | chip, filter pill, metadata row, sidebar, chapter detail bar       |
| author   | 50 chars               | feed footer, metadata row                                          |
| mood     | 100 chars              | feed card, sidebar, profile                                        |
| status   | 100 chars              | header row, sidebar, public profile                                |
| music    | 200 chars              | feed card, YouTube card fallback, profile                          |
| username | per `USERNAME_PATTERN` | header, profile card, public URL, block button label               |

- [x] Title at 200 — feed card, detail header (edit header still to do)
- [x] Chapter at 100 — chip, metadata row and filter pill truncate; chip row
      scrolls horizontally. Filter pill photographed (finding 12)
- [ ] Author at 50 — feed footer
- [x] A single unbroken token — body copy wraps in card, detail and textarea
- [x] Status at 100 — public profile, 440pt: two lines, full width, no overflow.
      Set on the QA account and reverted; the limit is a live `CHECK` constraint
      confirmed against prod
- [ ] Long values at max Dynamic Type
- [ ] **Photograph a 100-char chapter truncating in `PublicPostCard`** (finding 21) — fixed with the pattern proven in `1266721`, verified in code only; no
      public account has a chapter that long

## Phase 7c — Hierarchy sweep — **complete**

The system settled on the entry detail, applied surface by surface with a
screenshot each — not a find-and-replace, because three of the four attempts on
that modal were wrong in a way only a screenshot showed. The system itself is in
`/frontend`.

| Surface                    | Looked at | Applied | Notes                                             |
| -------------------------- | --------- | ------- | ------------------------------------------------- |
| `PostCard`                 | [x]       | [x]     | `74c20b7` — findings 18, 19                       |
| `PublicProfileView`        | [x]       | [x]     | findings 20–24; 2 deferred                        |
| `ProfileModal`             | [x]       | [x]     | `b09d127` — findings 25, 26; all three tabs       |
| `SettingsModal`            | [x]       | [x]     | No findings — icons already correct               |
| `ModerationView`           | [x]       | [x]     | `6b34d0d` — findings 32, 33                       |
| `LoginForm` / `SignUpForm` | [x]       | [x]     | `cc3fed1` — findings 30, 31                       |
| `EmptyState`               | [x]       | [x]     | No findings — clean                               |
| `Sidebar`                  | [x]       | [x]     | `5728fa2` — findings 28, 29. **Not desktop-only** |

A second `/frontend` audit (2026-10-01) swept every surface for contrast on
tints and found 89–94, fixed in `8db58b1`.

## Phase 8 — Adverse states — as complete as this rig allows

- [x] `ErrorMessage` — seen after a simulator reboot; recovery worked
- [x] `PostSkeleton` / `SidebarSkeleton` — captured; mirrors the real layout.
      Only visible during the splash crossfade, so colours not judged in isolation
- [x] `Toast` **error** — caught on device from a real failure; produced finding 35
- [~] `Toast` **success** — not photographed. Same component and positioning;
  only icon, colour and duration differ. Verified by reading
- [ ] `LoadingSpinner` in isolation — the native splash covers it
- [~] Rapid taps on reactions — **inconclusive.** The 400ms cooldown is a silent
  no-op by design, so two back-to-back taps netting zero fit both "both landed"
  and "neither landed", and tap timing is not controllable here. Code-verified
- [ ] Session expiry — fires only when a token _refresh_ fails; needs a session
      revoked from the Supabase dashboard
- [ ] Offline banner — needs a real device in Airplane Mode

## Phase 9 — Accessibility — **complete**

- [x] Dynamic Type at `accessibility-extra-extra-extra-large` — onboarding
- [x] Same across **feed, composer, settings, profile** at 440pt — nothing
      truncates, modal footers keep one row, the profile tabs fit, and
      `[data-text-scaled]` drops the title's ✨. At 375pt the composer footer
      wraps by design (finding 51)
- [x] Reduce Motion actually enabled — two frames 2s apart byte-identical;
      produced finding 37
- [x] Focus traps in every modal — `AuthModal`, `ConfirmDialog`, `PostModal`,
      `NewPasswordModal`, `ProfileModal`, `ReportDialog`, `SettingsModal`, plus
      `OnboardingFlow`
- [x] `aria-label` on every icon-only control, in plain English with no voice

## Phase 10 — Theme sweep — **complete**

One dense screen (feed with an entry) in each theme.

- [x] classic-xanga — finding 38
- [x] emo-dark
- [x] scene-kid — title 14.3:1 at its brightest stops
- [x] myspace-blue — finding 39. First reported clean because the sweep used the
      3:1 large-text bar; a phone's title needs 4.5
- [x] y2k-cyber — 7.70. The silver primary buttons are deliberate
- [x] cottage-core — headings 8.04 / 7.28
- [x] grunge — 5.82
- [x] pastel-goth — 7.82

## Phase 11 — iPhone SE (375 × 667pt) — **complete**

2026-09-16/17, time-boxed on request (small phones are a shrinking share).

- [x] Signed out: intro, sign-in with keyboard, public profile as a visitor,
      report dialog (opened and cancelled; prod confirmed no report). Findings 45–49
- [x] Signed in as `ldonald234`, including max Dynamic Type: entry view with the
      overflow fixture, composer with keyboard, Settings, all three profile tabs,
      `ConfirmDialog`. Findings 50–56

## Phase 12 — Newer iPhones — **complete**

2026-10-01: iPhone 17e (390 × 844pt, notch), iPhone 17 (402 × 874pt) and
iPhone Air (420 × 912pt). The Pro Max was the audit device throughout; the 17 Pro
matches the 17.

- [x] Signed out: intro (17e, 17, Air), sign-up with keyboard (17), public
      profile as a visitor (Air, emo-dark). Finding 84
- [x] Signed in as `ldonald234` on the 17e: feed and its end, entry view,
      composer with keyboard and the empty-field error, profile editor, avatar
      picker, Settings, max Dynamic Type, and the dead-link message arriving in
      the running app — finding 78's native path, first seen on a device.
      Findings 85–88

---

## Findings log

Severity per `/mobile`: **CRITICAL** rejection risk or dead feature ·
**HIGH** broken on a device · **MEDIUM** polish. Numbers 40–42 were never
assigned.

**114 findings, all fixed except 52** (left as is on purpose).

| #   | Sev      | Surface                  | Finding                                                                                                                                                                                                                                            | Status                                                 |
| --- | -------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | MED      | Chapter chips            | Active badge 3.61:1 on the default theme                                                                                                                                                                                                           | Fixed `df02d73`                                        |
| 2   | MED      | Auth screen              | `--link-color` 4.11:1 on the classic gradient, 4.14 on cottage-core                                                                                                                                                                                | Fixed `d683a7a`                                        |
| 3   | MED      | Links, emo-dark          | `--link-hover` darker than resting on a dark theme, 3.69:1                                                                                                                                                                                         | Fixed `d683a7a`                                        |
| 4   | MED      | Chapter chips            | Inactive badge 4.47:1 on emo-dark                                                                                                                                                                                                                  | Fixed `d683a7a`                                        |
| 5   | MED      | Header nav               | Home/Profile/New Entry identical, labels hidden on mobile                                                                                                                                                                                          | Fixed `52d94df`                                        |
| 6   | MED      | App-wide                 | 71 of 96 buttons had no pressed state                                                                                                                                                                                                              | Fixed `52d94df`                                        |
| 7   | HIGH     | App-wide                 | 8 `:hover` rules unguarded; marquee pause latched on tap                                                                                                                                                                                           | Fixed `47ff34d`                                        |
| 8   | MED      | Entry detail             | Chapter dressed as a filter chip — inert control in a real control's costume                                                                                                                                                                       | Fixed `c6c6696`                                        |
| 9   | HIGH     | Feed card                | `line-clamp-2` defeated by `flex` on the same element; a 200-char title ran 5 lines past the card padding                                                                                                                                          | Fixed `1266721`                                        |
| 10  | MED      | Entry detail             | A 200-char title squeezed `~ edit entry ~` into a 3-line, one-word column; header now stacked                                                                                                                                                      | Fixed `1266721` / `b7e67de`                            |
| 11  | MED      | Entry detail             | 100-char chapter ran off the right edge with no ellipsis — flex item without `min-w-0` — pushing date and author out of view                                                                                                                       | Fixed `1266721`                                        |
| 12  | HIGH     | Filter pill              | `chapter: <name>` had no width constraint and forced the **whole document** into horizontal scroll, clipping header, journal title and every card                                                                                                  | Fixed `b7e67de`                                        |
| 13  | MED      | App-wide                 | `.xanga-button-ghost` labels `--accent-primary`: 2.38:1 on a modal header gradient (3.20 cottage-core, 3.93 myspace-blue, 4.31 grunge). Now paints `--card-bg` beneath                                                                             | Fixed `b7e67de`                                        |
| 14  | MED      | Entry detail             | Action row hard left under the title at `gap-2` — read as one segmented control continuing the text block                                                                                                                                          | Fixed `3b0a718` / `8767deb`                            |
| 15  | MED      | Entry detail             | No middle tier: 20–24px title, 13px `.prose` body, 12px metadata — the entry read no louder than its byline. `.prose-reading` added                                                                                                                | Fixed `95aa9bb`                                        |
| 16  | MED      | Entry detail             | Four metadata facts at one size, weight and colour joined by `·`; separators orphaned onto a new line when the chapter wrapped                                                                                                                     | Fixed `83be72e`, refined `fca81c5` `4e8f90b` `4fa4c95` |
| 17  | MED      | Entry detail             | Corner sparkles were `✨`, which ignores `color` — the intended tint did nothing, pale gold on a cream band. Now `✦`                                                                                                                               | Fixed `1342690`                                        |
| 18  | MED      | Feed card                | Chapter is genuinely tappable but painted `--accent-primary` on the header gradient (2.38 classic-xanga, 3.13 myspace-blue, 3.20 cottage-core) with `hover:underline` as its only affordance on a platform without hover                           | Fixed `74c20b7`                                        |
| 19  | MED      | Feed card                | `📅` carried a dead `color: var(--accent-primary)` (emoji ignore colour); byline semibold in accent made the least consequential fact the loudest in the footer                                                                                    | Fixed `74c20b7`                                        |
| 20  | MED      | Public profile           | Entry chapter `--accent-primary` on the card header gradient — 2.38 classic-xanga, 3.13 myspace-blue, 3.20 cottage-core, 4.31 grunge. Not a control here, so it takes the `name` treatment: italic `--text-subtitle`, 4.51 worst case              | Fixed `abe31f8`                                        |
| 21  | MED      | Public profile           | Entry chapter had no `min-w-0`/`max-w`/`truncate` — a 100-char chapter overflows the card header. Same class as 11. `gap-y-0.5` also collapsed the band's rows once it wrapped                                                                     | Fixed `abe31f8`                                        |
| 22  | MED      | Public profile           | No middle tier: 18px title over 14px body over 12px chrome, with the body on neither the scanning nor the reading step. Now `.prose-reading` + `text-xl`                                                                                           | Fixed `abe31f8`                                        |
| 23  | MED      | Public profile           | The marquee used `.marquee`, **a class defined nowhere in `index.css`** — on the most visitor-facing screen it never scrolled or clipped and wrapped onto two static lines                                                                         | Fixed `abe31f8`                                        |
| 24  | MED      | Public profile           | Action row at `gap-2` put a bold underlined caution link 8px beneath a filled primary button, on three wrapped rows                                                                                                                                | Fixed `abe31f8`                                        |
| 25  | MED      | ProfileModal             | Eleven section headings rendered three ways — retro icons, Pepicons, bare. Pepicons mark controls, so these were the control system doing a section's job                                                                                          | Fixed `b09d127`                                        |
| 26  | MED      | ProfileModal             | `status message` and `emoji style` carried the _same_ stars glyph, so the icon encoded nothing                                                                                                                                                     | Fixed `b09d127`                                        |
| 27  | MED      | Public page tab          | `private by default` rendered as a bordered, rounded, filled, bold span a thumb's width above a real button — an inert status dressed as a control, third time after finding 8 and the public profile's stat pills                                 | Fixed `b09d127`                                        |
| 28  | MED      | Sidebar                  | Expanded, the summary row repeated the card beneath it — the identity three times in the top third, permanently for anyone who expands once (it persists)                                                                                          | Fixed `5728fa2`                                        |
| 29  | MED      | Sidebar                  | `About Me`, `Stats`, `📖 Chapters`, `Current Mood:`, `Entries:` in Title Case against ~14 lowercase headings elsewhere                                                                                                                             | Fixed `5728fa2`                                        |
| 30  | MED      | Auth screen              | `Input`'s label is `--accent-primary` and the form sat bare on the auth gradient: **4.11 classic-xanga, 4.14 cottage-core** — finding 2's numbers, which `d683a7a` fixed for `--link-color` only. Form now sits on `--card-bg` (4.82 worst)        | Fixed `cc3fed1`                                        |
| 31  | MED      | Auth screen              | Header read `Welcome Back` directly above a heading reading `~ welcome back ~`; both tabs Title Case too                                                                                                                                           | Fixed `cc3fed1`                                        |
| 32  | MED      | ModerationView           | Date was `toLocaleDateString()` — so the open report read `8/10/2026`: 8 October in most of the world, 10 August in the US                                                                                                                         | Fixed `6b34d0d`                                        |
| 33  | MED      | ModerationView           | No middle tier: below a text-xl heading everything was `text-xs` except one `text-sm` line, the reported entry included                                                                                                                            | Fixed `6b34d0d`                                        |
| 34  | MED      | ModerationView           | With the queue empty, the "hiding an entry makes it private" footnote sat under `~ nothing to review ~`, explaining an action the screen no longer offered                                                                                         | Fixed `325afd0`                                        |
| 35  | MED      | Toast / feed             | Toast and the floating `new entry` button were bottom-anchored ~0.5rem apart, so the toast (z-100, pointer events on) swallowed taps aimed at the button for the 5s an error toast lasts                                                           | Fixed `b9832aa`                                        |
| 36  | **HIGH** | Reactions                | **Reactions never worked.** `42P17` infinite recursion — the INSERT policy rate-limited by selecting from the table it guards. Count moved into a `SECURITY DEFINER` function                                                                      | Fixed, applied to prod                                 |
| 37  | MED      | App-wide                 | `MotionConfig reducedMotion="user"` sat inside the main return, so `AuthModal`, `PublicProfileView`, `ModerationView` and `AgeVerification` (early returns) ignored Reduce Motion — including the first screen a user sees                         | Fixed `7270da9`                                        |
| 38  | **HIGH** | Feed card, classic-xanga | `.xanga-title` (`#e5007c`) on the header gradient: **2.20:1**. A phone renders it at 18px bold, under WCAG's 18.66px cutoff, so the bar is **4.5:1**                                                                                               | Fixed `df7aee1`                                        |
| 39  | **HIGH** | Feed card, myspace-blue  | Same pairing, **4.00:1** — missed by a Phase 10 sweep run against 3:1. Title lightened, since it is a dark theme                                                                                                                                   | Fixed `df7aee1`                                        |
| 43  | MED      | ReportDialog             | The confirmation promised "...**and can ban repeat offenders**" — prod has no ban. A promise the product cannot keep, in copy App Review reads                                                                                                     | Fixed `96af7a4`                                        |
| 44  | MED      | Public profile           | The card was a 96pt avatar beside a 400pt column — a third of it an empty strip, and the mood/music panel squeezed to ~230pt. Identity row now holds name and handle only; everything else is full width                                           | Fixed `a2c1df1`                                        |
| 45  | **HIGH** | App-wide, every iPhone   | Content scrolled under the transparent status bar — an entry's date drawn over "9:41". Now a blur-only `body::before` strip, pixel-identical at rest                                                                                               | Fixed `09dc20e`                                        |
| 46  | MED      | Public profile, feed     | Two footers said "powered by YourJournal"; now Retrowave Journal                                                                                                                                                                                   | Fixed `09dc20e`                                        |
| 47  | MED      | Dialogs                  | `ConfirmDialog` and `ReportDialog` cancel buttons were `--text-muted`, against the no-grey rule. Now `.xanga-button-ghost`                                                                                                                         | Fixed `09dc20e`                                        |
| 48  | MED      | Intro, short screens     | Slide 4's empty-journal preview started ~100pt below the fold with nothing saying it scrolled. The intro compacts below 700pt of height                                                                                                            | Fixed `09dc20e`                                        |
| 49  | MED      | Intro + age gate, SE     | Header flush against the SE's 20pt status bar. `.safe-area-top` now adds room on home-button iPhones only                                                                                                                                          | Fixed `09dc20e`                                        |
| 50  | **HIGH** | Feed                     | The floating "new entry" button vanished after signing in until the app restarted — `showAuthModal` was never cleared once a user was present                                                                                                      | Fixed `ffb85b5`, confirmed on device 2026-09-17        |
| 51  | **HIGH** | Composer, SE             | Footer buttons clipped at both edges at max Dynamic Type on 375pt. The row wraps now                                                                                                                                                               | Fixed `ffb85b5`                                        |
| 52  | MED      | Feed, SE                 | The feed reads through a ~105pt slot at rest, because it is its own scroll container below a tall header                                                                                                                                           | **Not fixed, on purpose** — see the handoff            |
| 53  | MED      | Feed, SE                 | "find old entries" broke mid-word at max text because the count beside it would not shrink. The row wraps now                                                                                                                                      | Fixed `ffb85b5`                                        |
| 54  | MED      | App-wide                 | `font-bold` in the title font rendered regular on classic-xanga at 29 more sites. All now `.title-bold`                                                                                                                                            | Fixed `ffb85b5`                                        |
| 55  | MED      | Public page tab          | The tab and its publish dialog did not use the voice                                                                                                                                                                                               | Fixed `ffb85b5`                                        |
| 56  | MED      | `ConfirmDialog`          | Wrapped titles orphaned their closing `~`; now `text-wrap: balance`                                                                                                                                                                                | Fixed `ffb85b5`                                        |
| 57  | MED      | Sidebar                  | "current mood:" and the mood sat on two rows; now one row that wraps                                                                                                                                                                               | Fixed `c0c1a15`                                        |
| 58  | MED      | Feed search card         | The collapsed "find old entries" card always rendered its empty filter-chip container, adding 12pt of dead margin                                                                                                                                  | Fixed `c0c1a15`                                        |
| 59  | MED      | Feed                     | The floating "new entry" button could sit over the last post's reactions with nothing left to scroll — the feed's own box never got the page's clearance. Previously dismissed; your screenshots showed it. Feed now ends in `.feed-fab-clearance` | Fixed `d1dbacb` / `fbb4840`                            |

| 60 | **CRITICAL** | Account deletion | **Deleting an account failed for every user.** Prod's `profiles_id_fkey` was NO ACTION though the migrations declare CASCADE, so `delete_user_account` raised 23503 and rolled back. Guideline 5.1.1 | Fixed `58275a8`, applied to prod, verified by deleting `nonoabc2345` |
| 61 | MED | Account deletion | A successful deletion ended on "~ ur session expired, sign in again ~" beside the farewell — the modal signed out directly, which `useAuth` reads as an expired session. A failure showed "references a record that does not exist" | Fixed `abacd08`, seen on the SE 2026-09-18 |
| 62 | MED | Outline buttons | Six dotted-outline buttons labelled in `--text-body`: Settings export and close, both cancels, dismiss, unpublish. Now `.xanga-button-ghost` | Fixed `4aed4fb` |

| 63 | MED | Splash curtain, web | The curtain ran on the website too: every page load, including a signed-out visitor on a shared profile link, sat behind ~1.25s of splash and a 470 KB image, and dark profiles flashed classic pink | Fixed `8595489` — native only; verified live |
| 64 | MED | delete-account | Resend was awaited with no timeout after the deletion committed; a hung send reached the app as a failure that said "nothing was removed" while the account was gone | Fixed `8595489`, deployed v4 |
| 65 | MED | notify-report + prod drift | Prod lacked the `profiles_username_format` check (20260315000002 never applied), and the report email's preheader put the reporter's username into HTML unescaped | Fixed `8595489` (escaped, deployed v8); constraint applied 2026-09-19 with approval |
| 66 | LOW | Account deletion copy | Every failure said "nothing was removed", including dropped connections that can follow a completed deletion | Fixed `8595489` — only a server-reported rollback says so |

| 67 | MED | Sign-up, public page | The display name — a public page's heading — still came from the email's local part after usernames became chosen, and that default is why no new user had ever seen first-run setup | Fixed (migration `20260919010000`) |
| 68 | MED | Usernames | admin, support, moderator, official and anything with "retrowave" were free, so anyone could pass as the operator publicly and in report emails | Fixed — reserved in app and prod |
| 69 | LOW | Sign-up | A name taken between the check and sign-up became a silent `name_xxxxxxxx`; first-run setup now says so | Fixed |
| 70 | LOW | Sign-up | Unconfirmed sign-ups held usernames forever; profiles are now created on confirmation | Fixed — trigger moved |
| 71 | LOW | Sign-up, iOS AutoFill | The username field sat between email and password, where AutoFill takes the saved login; now first | Fixed (plausible, not reproduced) |

| 72 | MED | Confirmation email | `{{ .Data.username }}` printed the raw sign-up metadata, which anyone with the anon key can set to any text and send to any address: phishing copy from our domain. GoTrue escapes markup, not words | Fixed — `hook_before_user_created` (migration `20260923000000`, run 2026-09-24; hook switched on the same day). Verified by calling it: a handle passes; a sentence, object, number, capitals, `support` and 31 characters are refused. Not yet seen on a real sign-up |
| 73 | MED | Rename cooldown | Users could write `username_changed_at` directly (update policy covers every column), or blank their username and pick a new one; either reset the cooldown, and with tombstones allowed unlimited name hoarding | Fixed — migration `20260923000000` run 2026-09-24; the trigger fires on every update and pins the date (checked in prod) |
| 74 | LOW | Rename cooldown copy | The cooldown error carried a UTC calendar date read as local — a day early east of UTC | Fixed — full timestamp, formatted on device |
| 75 | LOW | Profile editor, VoiceOver | A locked username field did not say why; the hint was not linked. `Input` also dropped its error link whenever a caller passed `aria-describedby` | Fixed — linked, and `Input` merges both |
| 76 | MED | Prod drift | Rows 72 and 73 said Fixed while prod had no hook function, the hook switched off, and the old guard — both holes still open | Fixed 2026-09-24 — migration run, hook on, both checked in prod |
| 77 | LOW | Confirmation email | The template's 30-character backstop could be bypassed by sending the username as a list or object: `len` counts items, and printing writes out the contents | Fixed — plain-text check first; pushed, live == repo |
| 78 | MED | Auth links, web | A dead confirmation link — expired, used, or replaced by a resend — opened the site on its ordinary intro with the error left in the address bar: after tapping "confirm my email" that reads as success (reported 2026-09-25 as "the first link was still valid"; prod showed the account unconfirmed). The error message was native-only, and even there fired before App was listening | Fixed — the web reads error callbacks too, and the message waits for App; verified in the browser |
| 79 | MED | First-run setup | Setup was the edit-profile form with setup fields on: welcome box, pic, name, username, status and 8 themes on one scroll, name focused on open. With the keyboard up on an iPhone 16 (Safari) only one field fit, nothing said only the name was required, the username was asked again (spending the free rename), and the error was "Please enter a display name to get started" | Fixed — `ProfileSetup`, three steps (name required → theme with a live sample entry → optional pic and status, "skip 4 now"), panel pinned to the top; verified in Safari on the iPhone 17 and SE with the keyboard up |

| 80 | HIGH | Profile editor, first-run setup | Five seconds in another app wiped every unsaved edit in the profile editor (typed status 24/100 → 0/100; a picked theme reverted and the old one re-selected), and snapped setup's live theme preview back while the chosen card stayed marked. supabase-js reports `SIGNED_IN` on every return to the page; `useAuth` refetched the profile, a new object made `ProfileModal` re-sync all fields, and the saved theme was re-applied. Web tab switches too | Fixed `1eb335f` — `fetchProfile` keeps the loaded profile when the row is unchanged; reproduced and then verified fixed on the SE (`index-CzPag2b4.js`) |
| 81 | MED | First-run setup | A display name the content filter refuses (e.g. "emma van dyke") passed step 1 and came back as a toast on step 3, two screens from the field — only "taken" usernames routed back | Fixed `1eb335f` — step 1 runs the save's own check and says so under the field |
| 82 | MED | Session, iOS | Reopening the app offline after its token expired said "ur session expired, sign in again" to someone still signed in: `getSession()` returns a retryable network error and keeps the session, and the resume check treated any error as expiry | Fixed `1eb335f` — retryable errors say nothing; proven by test, not reproducible on the simulator (shared network) |
| 83 | LOW | Usernames, swap case | Picking a handle in setup after sign-up assigned `<chosen>_<id8>` spent the free rename, so a typo in it was locked for 30 days | Fixed `8034cb6` — migration `20260930000000` run 2026-09-30; the first move off an assigned name stays free. Live body identical to the file, trigger enabled (checked in prod) |

| 84 | MED | Intro, newer iPhones | The last slide's preview card sat under the footer at rest on the iPhone 17e (~80pt hidden), 17/17 Pro and Air; the compact rule only applied below 700pt, on the belief that no Face ID iPhone needed it | Fixed `fec6021` — that slide alone compacts up to 940pt; verified on the iPhone 17 (~58pt to spare), slides 1–3 unchanged |
| 85 | MED | Every modal, Face ID iPhones | ~34pt lost under every modal's buttons, ~68pt with the keyboard up: the footer reserved the bottom safe area though the panel floats mid-screen, and the overlay added the safe area to a keyboard height that already reaches the screen's edge | Fixed `fec6021` — footer drops it; overlay and panel reserve `max(safe area, keyboard)`; verified on the 17e at rest and with the keyboard |
| 86 | MED | Avatar picker | "save changes" with the picker open saved the old avatar and closed, dropping the pick with no word | Fixed `fec6021` — the editor saves what the picker shows; test fails on the old code |
| 87 | MED | Avatar picker | The selected style chip used `--accent-secondary` on a tint: 4.20 classic-xanga, 3.82 emo-dark, 3.73 cottage-core, and read as disabled | Fixed `fec6021` — selected chips are `--text-body` on a 15% accent tint with an accent border; seen on the 17e |
| 88 | LOW | Avatar picker | Chips had no `aria-pressed`; "randomize!" and "~ use this ~" were both solid, stacked; "click 2 pick" on a phone | Fixed `fec6021` |
| 89 | MED | Composer, profile tabs, reactions, sidebar, banner, public page | Accent text on a tint of its own accent — the general case of 87: composer toggle 3.92, profile tabs 3.79, active reaction count 3.54, sidebar active chapter 4.19, offline banner 3.58, "~ unblock ~" 3.73, linkless song title and pending notice 4.24 | Fixed `8db58b1` — text on a tint is `--text-body`; border, fill or an inset bar carries the accent; song title is italic `--text-subtitle`; unblock is `.xanga-button-ghost`. Rule in `/frontend`. Composer and profile tabs seen on the 17e, cottage-core and emo-dark |
| 90 | MED | Feed end, footer, public page | `--text-muted` faded with `opacity` failed on 7 of 8 themes (worst 2.60) | Fixed `8db58b1` — opacity dropped; rule in `/frontend` |
| 91 | MED | Header | Settings and log-out were grey twins; log-out signs out everywhere | Fixed `8db58b1` — both `--text-title` (the accent measures 2.38 on classic's gradient); log-out keeps its label on phones. Seen on the 17e |
| 92 | LOW | ConfirmDialog | Delete confirmations wore the save/publish fill; the accent-secondary border vanished on cottage-core and grunge; smaller serif than other primaries | Fixed `8db58b1` — `tone="danger"`: `--link-caution` fill, `--card-bg` text (4.77 worst) on delete entry, delete account, block and discard; every confirm is `.xanga-button`. Seen on the 17e |
| 93 | LOW | Age screen | Stiff errors ("Please select your birth year"); year select had no ▼ | Fixed `8db58b1` — `ui/Select`, errors in the voice. Code-read; normal sign-ups never reach it |
| 94 | LOW | `public/support.html` | Email pill `#d6157e` on `#fff0f5` = 4.46 | Fixed `8db58b1` — pill on white, 4.92 |
| 95 | MED | Chapter privacy, phones | One stray tap on "📖 public" published every entry in a private chapter, with no confirm — though renaming a chapter out of private asks (`chapterChangeRepublishes`). The pair's comment, and the 10-16 report to you, said a stray tap could not | Fixed `0242c82` — un-hiding a chapter on a public profile asks "~ this goes public ~" (phones and desktop); silent on a private profile. Seen on the 17e as `ldonald234` (private profile): private → public with no dialog, as designed, and back. The dialog itself not seen on a device — it needs a public profile with a chapter, and `retrodemo` is never a fixture |
| 96 | LOW | Chapter chips, VoiceOver | VoiceOver reads 🤫 as "shushing face", so the phone chips stopped saying a chapter is private (🔒 read "locked"); the chips have no label of their own | Fixed `0242c82` — screen-reader ", private" on private chips, like the sidebar; test |
| 97 | LOW | Chapter privacy | The pair moves only when the save returns, so a change of mind in that window landed on the stale side and was dropped | Fixed `0242c82` — controls disabled and the group `aria-busy` while saving |
| 98 | LOW | Log out | Offline, log-out always failed with "try again": even scope `local` asks the server first, and supabase-js keeps the session when it cannot. The failed attempt also left `deliberateSignOutRef` set, which would swallow a later real expiry's "session expired" | Fixed `0242c82` — "ur offline, connect 2 log out"; flag reset on failure; test fails without it. Not reproducible on the simulator (shared network) |
| 99 | LOW | Rate-limit helpers | `recent_post_count` and `recent_reaction_count` (SECURITY DEFINER, EXECUTE to authenticated for their policies) counted any id for any signed-in caller — another user's entries in the last hour, private ones included. Whether another user's id is obtainable was not checked | Fixed `0242c82` — migration `20261016000000` pasted 2026-10-16, guard passed, verify query true/true; counts only `p_user = auth.uid()`, which is what both policies pass |
| 100 | MED | Safety tab (edit profile) | A blocked person is listed as the first 8 characters of their user id ("748e75eb...") — `useBlocks` selects only `blocked_id, created_at` and the row prints `blocked_id.substring(0, 8)`, so with two blocks you cannot tell whom you are unblocking | Fixed `885b15d` — `get_blocked_users` (SECURITY DEFINER, migration `20261017000000`, pasted 2026-10-18 and verified by query) returns display name and username only while the blocked page is public, since a post owner can read reactor ids; otherwise "someone w/ a private page" + the block date. Seen on the 17e (one block of `codex-qa-24e3a82f`, unblocked) |
| 101 | LOW | Block confirm, public page | "You can undo this later in settings." — the gear (`Open settings`, `SettingsModal`) has no block list; unblocking is edit profile → safety (`PublicProfileView.tsx:463`) | Fixed `885b15d` — "undo this later in edit profile, under safety". Seen on the 17e |
| 102 | MED | Settings, delete account | Caution text on a 12% tint of the caution colour (finding 89's pattern, with `--link-caution` in place of an accent): 4.26 classic-xanga, 4.06 cottage-core, for 12px bold that needs 4.5. Its comment had measured against `--card-bg`, not the tint | Fixed `4895f32`: tint dropped, outline and text kept, 5.02 / 4.77. Seen on the dev server in cottage-core and emo-dark |
| 103 | MED | Sidebar cursor trail (desktop) | Three solid `.xanga-button` fills, so three primaries in one row, with the unpicked ones faded to 0.6: labels 2.52–3.92 on 7 of 8 themes. It is `hidden lg:block`, so no phone pass reached it | Fixed `4895f32`: the avatar picker's chips (`--text-body`; accent border and 15% tint when picked), 6.08 worst. Seen at 1280 in cottage-core and emo-dark |
| 104 | LOW | Avatar picker | The selected avatar's check was hardcoded `text-white` on `--accent-primary`: 1.37 scene-kid, 1.77 y2k-cyber, 2.81 pastel-goth (a glyph needs 3:1). The accent outline still marked the pick | Fixed `4895f32`: `--card-bg`, 4.82 worst. Seen on scene-kid |
| 105 | LOW | Edit profile, locked username | A username in its 30-day lock was faded with `opacity-60`: 3.44 cottage-core, 3.71 classic-xanga, 3.87 grunge | Fixed `4895f32`: no fade, `cursor-not-allowed`; the hint under it already says it is locked and until when. Measured only, because `ldonald234` is not in a lock |
| 106 | LOW | `privacy.html`, `terms.html` | Email pill `#d6157e` on `#fff0f5` = 4.46; finding 94 had fixed `support.html` only | Fixed `e95e397`: pill on white, 4.92. Seen on the dev server |
| 107 | MED | Every email | The footer links (site, support address) were the accent on the blush page, 4.11 at 12px: finding 2's pairing, in email | Fixed `e95e397`: `BRAND.link` = `--link-color`, 4.91 on the page and 5.87 on the card. Six auth templates pushed 2026-10-20 and read back equal to the repo. `delete-account` and `notify-report` pick it up at their next deploy |
| 108 | MED | Desktop hover, app-wide | Hover took text below AA: `.xanga-button`'s brightness filter (3.92 classic-xanga, 4.09 emo-dark), `.xanga-button-ghost`'s accent tint behind accent text (4.19 classic, 4.26 cottage-core), `.xanga-link-caution` fading to 0.75 (3.12 cottage-core), and six inline `hover:opacity` fades (down to 3.35) | Fixed `e95e397`: buttons lift and glow, ghosts go to a solid accent outline, caution links drop the underline, and nothing fades. Primary and ghost hover read back on the dev server |
| 109 | MED | Chapter header (desktop) | "🤫 make private" was grey (`--text-muted`) and "📖 make public" was accent on a border tint. It publishes or hides a chapter, so by the tier rule it is an action | Fixed `e95e397`: `.xanga-button-ghost` both ways. Seen at 1280 in cottage-core beside "~ show all ~" |
| 110 | LOW | Entry editor header | The ⋮ (edit mode) was grey on the header, though header controls are `--text-title` (finding 91) | Fixed `e95e397`: `--text-title`, like the ✕. Seen |
| 111 | LOW | Toasts | Bold title font without `.title-bold`, so they read as regular on classic-xanga | Fixed `e95e397`: `.title-bold`. Seen 2026-10-22 on the iPhone 17 Pro: an expired-link deep link's toast reads bold |
| 112 | LOW | Intro, sign-in, editor | Stiff copy: three Title Case intro titles beside a lowercase one ("~ Your Personal Diary ~"), "Check your email for the magic link!", "Account created! You are now signed in", and the editor's "Only you can see this entry." | Fixed `e95e397`: in the voice and lowercase. The editor hint and all four intro titles were seen (2026-10-22). The magic-link and account-created toasts are code-read only, since each sends an email or creates an account. Lowercase "your" in tilde labels ("~ set your status ~") left as is |
| 113 | MED | Blocking, reactions | The block dialog promises "they won't be able to react to yours", but the `post_reactions` INSERT policy's block check can never match: it joins `posts` and `user_blocks`, which RLS limits to the caller's own rows. The policy also never checks that the entry is the caller's or public, so anyone signed in can react to any entry id, private ones too. No screen reacts to another person's entry (the feed is your own), so this is reachable through the API only | Fixed `d94497f` — migration `20261022000000` pasted 2026-10-22; in a rolled-back `DO` block a block either way and a private entry are refused (42501), a public entry with no block inserts; privacy smoke 9/9. Found by /fullstack: proven read-only on prod: as `authenticated` with `rainbowpudding1`'s id, `codex-qa-24e3a82f`'s public entry is 0 rows and the policy check is true. 0 blocks and 0 cross-user reactions in prod. The fix: `20261022000000` adds SECURITY DEFINER `can_react_to_post` (own or publicly visible entry, no block either way); logic checked read-only on prod entries, guard checked against the live policy |
| 114 | LOW | Rate limits | A limit hit says the wrong thing: the 11th entry in an hour and the 61st reaction in a minute fail the RLS check (`42501`) and say "You do not have permission to perform this action."; the 11th report in an hour raises `P0001`, which says "Something went wrong. Please try again." | Fixed `12ffaa0`: `createPost` and `toggleReaction` map 42501 to `RATE_LIMIT_MESSAGES` (`errors.ts`), and `/too many reports/i` names the report limit with no number (prod has two: 20 an hour signed in, and a signed-out cap per entry). Checked read-only on prod: an own entry's only other INSERT check is `user_id = auth.uid()`, the app reacts only to your own entries, and the report text is prod's raise. Tests fail without the fix. Not triggered live (it takes 10 real entries). Found by /fullstack 2026-10-22 |
| 115 | MED | Blocking, privacy | An entry's owner can learn who reacted to it. The `post_reactions` SELECT policy lets the owner read reactors' user ids, `toggle_user_block` blocks any id, and `get_blocked_users` (`20261017000000`, finding 100) returns the username and display name of anyone blocked whose page is public. Block each reactor id, read the list, toggle again to undo: the reactor never knows. It is prod's only id-to-username function; the UI shows reaction counts only, and `privacy.html` says reactions "stay private by default". API only | Fixed `2742989` — migration `20261022010000` pasted 2026-10-22; `toggle_user_block` is unblock-only and anon lost EXECUTE. In a `DO` block that always raised, toggling a public user's raw id inserted nothing and `get_blocked_users` named no one; blocking by username still worked. Found by /adversarial-review: proven from code and read-only prod queries (the live SELECT policy, `toggle_user_block`'s body, every function that touches `username`); not reproduced, because that needs block writes on prod. Fix: make `toggle_user_block` unblock-only; the app blocks only through `block_user_by_username` |
| 116 | MED | Blocking | Unblocking can block the person again. The safety tab's unblock button has no in-flight guard and `toggle_user_block` flips: a double tap deletes the block, then re-inserts it. Both succeed, so the row leaves the list and "unblocked" shows twice while the block stands. A lost response does the same on its own, since `withRetry` resends on network errors | Fixed `2742989` (same migration as 115): in the same `DO` block, two unblocks in a row both left 0 rows. The double toast that remained was fixed in `251d775`: unblock locks while its call is in flight. Seen on the dev server against prod as `ldonald234`, with one approved fixture block on `codex-qa-24e3a82f`: two clicks 60ms apart sent one request and showed one toast, and the button was disabled at 60ms; 0 blocks afterwards. Found by /adversarial-review: proven from code (`ProfileModal.tsx` unblock `onClick`, `useBlocks.ts` toggle call, `retry.ts` `isRetryable`, prod's `toggle_user_block`); not reproduced. Same fix as 115: an unblock-only RPC gives the same result however often it runs. Blocking is already safe (`block_user_by_username` is `ON CONFLICT DO NOTHING`) |
| 117 | LOW | Log out | "~ ur offline, connect 2 log out ~" also shows when the server is down. supabase-js 2.103.3 raises `AuthRetryableFetchError` for no response (status 0) and for 502–504 and 520–530 (`auth-js/lib/fetch.js`), so a Supabase or Cloudflare outage tells an online user to check their connection, the dead end finding 98 meant to remove | Fixed `b11b9ed`: `offline` only when the error's `status` is 0, so an outage gets "~ couldnt sign out :( try again ~". A new test with a 503 fails without the fix. Not triggered live: supabase-js keeps the `fetch` it had when the client was created, so the pane cannot stub a 503. Found by /adversarial-review 2026-10-22: proven from code (`useAuth.ts` `signOut`, `App.tsx` `handleSignOut`) |
| 118 | MED | Blocking, privacy | Finding 115's fix could be bypassed through the table. `user_blocks`' INSERT policy "Users can insert own blocks" (`20260225000001`) checks only `blocker_id`, and `authenticated` held INSERT, so an entry's owner could read a reactor's `user_id` (the `post_reactions` SELECT policy shows it), `POST /rest/v1/user_blocks` with it, read their username and display name from `get_blocked_users` while their page is public, and delete the row. The 115 fix closed the RPC route only. Exposure at the time: 0 cross-user reactions in prod, and the app offers no way to react to someone else's entry, so only an API-made reaction was exposed | Fixed `20261216000000`, applied 2026-12-16 through the Management API: the INSERT policy is dropped and INSERT revoked from `anon` and `authenticated`. Verified read-only in prod: only the SELECT and DELETE policies remain; `has_table_privilege` INSERT false for both roles; `block_user_by_username`, the only function that inserts, is SECURITY DEFINER owned by `postgres`, the table's owner, with RLS not forced, so blocking is unaffected; privacy smoke check 10 added and all 10 pass. Not exercised with a real block, which needs a prod write. Found by /adversarial-review 2026-12-16: proven from code and read-only prod queries (live policy, grants, `get_blocked_users` body) |
| 119 | LOW | Privacy page | The privacy page named no YouTube, though since `bfd1f18` every visitor to a public page fetches each linked song's title from `youtube.com/oembed` on load, before tapping anything, and the journal already loaded titles and thumbnails. Its processor list (Supabase, Cloudflare, Resend, OpenAI, DiceBear) was the whole disclosure | Fixed `2fabe39`: a YouTube paragraph says what the device loads, that YouTube sees the IP address and video, and links Google's policy; "last updated" December 2026. Found by /adversarial-review 2026-12-16: proven from code (`PublicProfileView.tsx` `useYouTubeInfo`, `parseYouTube.ts` `fetchYouTubeTitle`) |
| 120 | LOW | Reactions | Reacting to an entry deleted elsewhere (another device or tab) that the feed still shows said "You're reacting too fast". `can_react_to_post` is false for a missing entry and RLS runs before the foreign key, so the insert fails 42501, which `toggleReaction` read as the per-minute limit (finding 114) | Fixed `cb2e15b`: on 42501 the hook looks the entry up and says "~ that entry is gone ~" when it is missing; a failed lookup keeps the limit message. Reproduced in prod: as `authenticated`, an insert on a nonexistent `post_id` returned 42501 (a `DO` block that always raised; reactions 1 before and after). Two new tests. Seen in the app 2026-12-16 on the iPhone 17 Pro (iOS 27.2), Debug `cb2e15b`, as `ldonald234` with an approved fixture: one private entry inserted, shown in the feed, deleted on prod; tapping ❤️ on it showed "~ that entry is gone ~" and the heart rolled back. `ldonald234` and prod's counts re-diffed identical to the snapshot. Found by /adversarial-review 2026-12-16 |
| 121 | MED | Entries | Finding 114's message never reached the screen for entries. `App.tsx` replaced every `createPost` and `updatePost` error with "~ couldnt post that :( try again ~", so a writer at the hourly limit, offline, or over a field limit read a generic failure; `12ffaa0` noted it was "not triggered live" | Fixed `258335f`: `App.tsx` shows the hook's message and keeps its own copy only for the catch-all, now exported as `FALLBACK_ERROR_MESSAGE`. Seen in the app 2026-12-20 on the iPhone 17 Pro (iOS 27.2), Debug build of this change, as `ldonald234` with an approved fixture: 10 private entries inserted, an 11th public entry composed; the toast read "You've written 10 entries in the last hour. Try again in a little while." and the draft stayed. Fixture deleted; the account re-diffed identical to the snapshot, both entries' `updated_at` included. Found by the code audit 2026-12-19 |
| 122 | MED | Entries, reports | `withRetry` wrapped two writes that are not idempotent: the `posts` insert in `createPost` and `report_public_post`. A response lost after the commit would post the entry twice, or file and email the report twice | Fixed `258335f`: both run once; `block_user_by_username` (idempotent) keeps its retry. New test asserts `createPost` sends one insert and never calls `withRetry`. Found by the code audit 2026-12-19, per the AWS Builders' Library guidance to retry only idempotent calls |
| 123 | LOW | Database | Prod's advisors: anon could EXECUTE 14 SECURITY DEFINER functions, including `delete_user_account` and `export_user_data` (they no-op for a null `auth.uid()`); `get_user_chapters` and `is_reserved_username` had no fixed `search_path`; 11 RLS policies called `auth.uid()` per row; `pg_graphql` published the tables' schema to anon. Anon reached the RPCs both by a direct grant and through PUBLIC | Fixed `20261219000000`, applied 2026-12-20 through the Management API. `is_admin()` reached `authenticated` only through PUBLIC while `posts`' UPDATE and DELETE policies call it, so it is granted to `authenticated` before PUBLIC is revoked. Verified: `has_function_privilege` false for anon on the 7 RPCs, true for `authenticated` and `service_role`; a rolled-back `DO` block as `authenticated` ran `is_admin()`, a `posts` update and delete, the feed and `get_user_chapters`; anon REST got 42501 from `delete_user_account` and `export_user_data` and 200 from `get_public_profile` and a `posts` select; re-run advisors show 0 `auth_rls_initplan`, 0 `function_search_path_mutable`, and anon-executable only on the four public RPCs and three trigger functions (kept: PUBLIC, `handle_new_user` runs at every sign-up). Leaked-password protection stays off (Pro plan). Found by the code audit 2026-12-19 |
| 124 | LOW | Moderation | `moderateContent` fetched the edge function by hand with a token getter and the URL threaded through `App.tsx`; all three edge functions imported `serve` from `std@0.168.0` and supabase-js from esm.sh, both superseded. Moderation is also a client-side gate only: an insert sent straight to the REST API never reaches it, which the function's comment called a server check | Fixed `258335f`: `supabase.functions.invoke`, which sends the session JWT; `Deno.serve` and `npm:@supabase/supabase-js@2`; the comment now says where the gate is. Deployed 2026-12-19 (moderate-content v13, delete-account v7, notify-report v11) after diffing the live source against the repo. Proven 2026-12-20: finding 121's publish called moderate-content, and its stats for that quarter hour show 2 requests, 2 successes and no client errors. A rejection was not triggered. Found by the code audit 2026-12-19 |
| 125 | LOW | Code health | Leftovers from guest mode and earlier designs: sign-in toasts, `showAuthModal` and Header's signed-out branches that the auth wall made unreachable; unused `signUp`/`signIn` wrappers on `useAuth` and `signUpMagicLink`; `forwardRef` (deprecated in React 19); `tsconfig` and Vite aliases that disagreed and nothing used; a catch `signUpWithPassword` can never reach; dead exports; restating comments; lint without type information | Fixed `258335f`: all removed; `ModalFrame` takes `ref` as a prop; type-aware lint (`recommendedTypeChecked`, `projectService`) on `src/`, with `no-floating-promises` and `no-misused-promises`. Exercised in the app 2026-12-20: the auth wall's tabs signed out on the iPhone 17 Pro (iOS 27.3); the composer, settings and "new entry" signed in on the 27.2 one. Found by the code audit 2026-12-19 |
| 126 | HIGH | Chapter chips (phone) | A private chapter let the whole page slide sideways. The chip's `.sr-only` ", private" text (finding 96) is `position: absolute` with no positioned ancestor inside the scroller, so it escaped `overflow-x: auto` and widened the document: 521px on a 402px iPhone in iOS 27.3 Safari, left scrolled by 104 after tapping the last chip. In build 4 | Fixed `fdea33e`: `position: relative` on `.chapter-chip`. With it injected, the same Safari page measured 402 and would not scroll; the final CSS measured 402 in the pane. Found by the visual audit 2026-12-21 |
| 127 | HIGH | Archive, chapters, counts | Chapter filter, search, filters, sort and every count used the loaded entries only (20 at first). A chip saying 1 opened to "(0 entries) nothing matches" with no way to load more; "all entries 20" sat above chapters adding up to 64 | Fixed `fdea33e`: a narrowed view loads the remaining pages, says "still looking..." until done, and offers a retry if a page fails; `usePosts.totalCount` (a HEAD count) and `archiveCounts()` give true totals. Seen 2026-12-21 on the mock backend: loading, found, failed, retried, deleted. The count has not run on prod, where no test account passes 20. Search past an entry's first 500 characters: finding 136. Found by the visual audit 2026-12-21 |
| 128 | MED | Placeholders, app-wide | Tailwind's default 50% text colour: 2.68 cottage-core, 2.85 classic-xanga, 3.04 grunge, 3.77 emo-dark, 3.96 pastel-goth | Fixed `fdea33e`: 75% `--text-body` into `--input-bg`; worst 5.08. Found by the visual audit 2026-12-21 |
| 129 | MED | Header status (phone) | A long status was cut mid-word with no ellipsis: `truncate` sat on a flex container, whose bare text `text-overflow` ignores. Capped at 140px with 296 free | Fixed `fdea33e`: `truncate` on a child span, caps removed. Seen 2026-12-21 on the mock backend. Found by the visual audit 2026-12-21 |
| 130 | MED | Entries, markdown | Lists had no bullets or numbers (Tailwind's reset), though the editor says "markdown supported" | Fixed `fdea33e`: `list-style` and an accent `::marker` in `.prose`. Bullets seen on the mock backend; numbers not looked at. Found by the visual audit 2026-12-21 |
| 131 | MED | Feed scrollbar (desktop) | White on dark themes: `scrollbar-width: thin` makes Chrome ignore `::-webkit-scrollbar` | Fixed `fdea33e`: `scrollbar-color` from the theme's scrollbar variables. Seen on emo-dark at 1280. Found by the visual audit 2026-12-21 |
| 132 | LOW | Edit profile | The panel was sized by its content, so the tab row moved 189px between "vibe" and "safety" | Fixed `fdea33e`: `h-dvh sm:h-[46rem]`, capped by `.modal-panel-safe`. Same y on all four tabs at 402 and 1280; seen in the app on the 27.2 iPhone 17 Pro, keyboard up. Found by the visual audit 2026-12-21 |
| 133 | LOW | Copy | Public page buttons said "your"; signed out, "browse home" (and "go home" on a missing page) led to the same sign-up form as the button beside it; the feed card's mood and song labels were capitalised unlike every other screen | Fixed `fdea33e`: "ur", home only when signed in (new test), labels match. Found by the visual audit 2026-12-21 |
| 134 | LOW | Small text | Muted text on accent tints: the YouTube label 4.36 emo-dark and 4.49 y2k-cyber; a selected theme or emoji style's description 4.29 emo-dark | Fixed `fdea33e`: `--text-body` on the tint. The sweep finds nothing in the feed, composer or "vibe" tab on any theme. Found by the visual audit 2026-12-21 |
| 135 | MED | Feed | After a delete or a filter, cards overlapped or left gaps of up to 148px and stayed that way: the virtualizer stored measured heights by index | Fixed `7408351`: `getItemKey` returns the entry id. Seen 2026-12-21 on the mock backend: no gaps after a delete, a filter, clearing it, and a scroll. Found by the visual audit 2026-12-21 |
| 136 | MED | Search | Search missed any word past an entry's first 500 characters: the feed RPC cuts `content` there and search matched the excerpt. No one had hit it: prod's longest entry is 141 characters | Fixed `90f7644`: `useFullEntryText` fetches the entries marked `content_truncated` (20 per request, once per edit) when a search is typed, and matches on the device, so search words are not sent. Seen 2026-12-21 on the mock backend, 64 entries with 7 long: found on page 3, "still looking..." while slow, failed, retried, and no second request for the next search; found in iOS 27.2 Safari too. The request has not run in prod for lack of a long entry; its form returns 200 there. Left open by finding 127 |
| 137 | MED | Reports | The report email function believed its caller: anyone with the public key could make it email support@ with made-up reports | Fixed `82e498e`, deployed 2026-12-21 (`notify-report` v12): it takes only a report id, loads the row itself, emails only reports under 10 minutes old, and stops at 25 reports a day for signed-out reports, 50 for signed-in ones. Tests run the real handler; two fake calls to the live function sent nothing, and one real report filed on the live site 2026-12-22 was emailed (the function answered `emailed: true`). Found by the security audit 2026-12-21 |
| 138 | MED | Limits | A request made without the app could set `created_at` on entries and reactions, so back-dated rows never counted toward the hourly limits; five columns had no size limit | Fixed `82e498e` (`20261221000000`, applied 2026-12-21): column grants for only what the app sends, and four size checks. Proven on prod as a signed-in user in transactions that rolled back: back-dating refused; save, edit, react and the 11th-entry refusal still work. Found by the security audit 2026-12-21 |
| 139 | MED | Sign-in links | A link for a different account replaced the signed-in one without a word, so someone could be led to write private entries into another person's journal | Fixed `bac7fc6`: "~ switch accounts? ~" asks first and names the account the server says the link belongs to. Seen 2026-12-22 on the mock backend, web and iPhone SE: yes, no, same account, reset link, forged link, cold start; in the real app on iOS 27.2 a made-up link is refused. Signed out there is no prompt: such a link looks the same as a real magic link. Found by the security audit 2026-12-21 |
| 140 | LOW | Report email | The button used the app's own scheme, which mail apps can drop and a computer cannot open; the date was a raw timestamp; the folded SQL block showed open, its label run into the text before it | Fixed `2b6baa2`, deployed 2026-12-22 (`notify-report` v13): the button and a copyable link go to `#/report/<id>` on the website, the date reads "Dec 22, 2026, 1:37 PM UTC", the SQL block is gone. The rendered email was seen at phone width, and the link opens the reports screen on the mock backend, signed in or after signing in. A second real report was emailed 2026-12-22, and the user reached it on the live reports screen, signed in as admin; the test row is deleted. Found in the user's screenshot of a real report email |
| 141 | LOW | Avatars | The app only offers DiceBear pictures, but a request made without it could save any address, which a public page then loads for every visitor: unmoderated, and its host sees their IP address. Nobody had one | Fixed `273a749` (`20261222000000`, applied 2026-12-22): a CHECK allows only `https://api.dicebear.com/`. Another host and a lookalike host were refused on prod in a rolled-back transaction; the app's own avatars save. Found by the security audit 2026-12-21 |
| 142 | LOW | Profiles | Inserting a profile could have set `is_admin`: the guard fires on UPDATE only. Not reachable, since every account that can sign in already has its one profile | Fixed `273a749` (same migration): INSERT is granted on the six columns the app sends. A sign-up, the app's insert and a full profile edit still work (rolled-back transaction on prod). Found by the security audit 2026-12-21 |
| 143 | LOW | Database defaults | Every new function in `public` was callable by signed-out visitors until its migration revoked it, twice | Fixed `273a749` (same migration): the default no longer includes `anon` or PUBLIC. Existing functions keep their grants. Found by the security audit 2026-12-21 |
| 144 | HIGH | Profile | A profile refresh that failed (one runs on every return to the app) threw away the loaded profile. The editor then opened blank and saved the blanks over the real one, and private chapters counted as public | Fixed `ec43bc8`: the loaded profile is kept; if the first load fails, a retry and log out replace the journal. Seen on a mock server: a refresh that failed after 22s left the editor filled in. Found by the code audit 2026-12-23 |
| 145 | MED | Entries, links | The link blocklist matched inside words, so Rotten Tomatoes, Peacock, Google Analytics and Charles Dickens were refused as adult links, in private entries too | Fixed `19e48d0` in the app: ordinary words count only as a whole word of the site's name. The list is now one file for the app and `moderate-content` (`b679d27`, v16). Found by the code audit 2026-12-23 |
| 146 | MED | Failed feed | The loading and failed screens drew the header but not the windows it opens: settings, edit profile and new entry did nothing, and a failed log out said nothing | Fixed `ec43bc8`: one page, only the feed part is swapped. Seen on a mock server at 375. Found by the code audit 2026-12-23 |
| 147 | MED | Public page | Any connection problem said "profile not found" | Fixed `bbf3202`: the error with a retry; a missing profile still says so. Seen on the live site. Found by the code audit 2026-12-23 |
| 148 | LOW | Reactions | A reaction the server already had (a lost reply, or another device) was taken back with "This record already exists." | Fixed `bbf3202`: 23505 counts as saved. Seen on a mock server. Found by the code audit 2026-12-23 |
| 149 | LOW | Filters | The saved mood filter was erased at every launch; the other three were kept | Fixed `ec43bc8`: cleared only once every entry is loaded. Seen on a mock server. Found by the code audit 2026-12-23 |
| 150 | LOW | Toasts | The countdown restarted on every render of the page, so a 3s message could stay up for 10s | Fixed `bbf3202`: `useEffectEvent`. Covered by a test, not timed on a device. Found by the code audit 2026-12-23 |
| 151 | MED | Moderation | A long public entry in a non-Latin script skipped the AI check: the function's 100 KB cap was smaller than 50,000 such characters, and OpenAI's checker can fail on long non-Latin text sent whole. Both let the entry through | Fixed `b679d27`, deployed 2026-12-23 (`moderate-content` v16): a 320 KB cap, and text over 2,000 characters goes in pieces. Tested with OpenAI stubbed; no long entry has been saved on prod. OpenAI's per-minute token limit can still refuse the very longest. Found by the code audit 2026-12-23 |
| 152 | MED | Profile, search | A read that could not reach the server took 22s to say so: supabase-js retries reads by itself and `withRetry` repeated that, 12 requests in all | Fixed `855e437`: `.retry(false)` on the three `.select()` reads inside `withRetry`. About 1s on a mock server, down or dropped. Found while fixing finding 144 |
| 153 | MED | Session, offline | Opening the app with an expired token (an hour away) and no connection: about 50s of "loading", then the signed-out intro, though the session is kept. supabase-js retries the token refresh for up to 30s, twice, and `useAuth` reads `getSession()`'s network error as signed out | Fixed `c448290`: after 4s a "cant connect rn" screen with a retry, never the intro; the journal opens by itself once a refresh gets through. Seen in the browser and the 27.2 simulator on a mock server. A tap between two of the library's own attempts can show the message once more before it opens |
| 154 | HIGH | Moderation | Hiding a reported entry only made it private, and its author could make it public again. The one entry ever hidden was public again when checked | Fixed `d716358` with `20261224000000`: triggers refuse to publish it while its report is `actioned`; only the operator can lift that. Rehearsed on prod in a block that rolls back |
| 155 | MED | Moderation | A public page could not be reported for its name, status or bio, only its entries | Fixed `d716358`: "report this page", signed out too, with the page's words in the report email. Hiding a page takes down everything on it |
| 156 | MED | Moderation | Opening a private chapter published its entries with no AI check, and a public page's own text only met the word list | Fixed `d716358`: `lib/publish-check.ts`. Private text is still not sent. The check is still asked for by the app, not enforced by the database |
| 157 | HIGH | Moderation | A review of 154–156 found 15 problems. The main ones: leaving the "this goes public" dialog did not stop it, entries OpenAI never looked at were published, a tap on a lock sent a chapter to OpenAI with the page off, and a reported page could be reworded before review | Fixed `e93096f`: `lib/publish-check.ts` rewritten, `ConfirmDialog`, the reports screen, `notify-report`, `20261226000000`. Tried on the mock backend in a browser and an iPhone simulator |
| 158 | HIGH | Moderation | A review of 157 found four ways the publish check fell short: a page could be turned on with a bio, status, name or song the AI never looked at; a chapter opened on another device during the check was never checked; one entry the AI could never look at blocked publishing without being named; the privacy page did not say that entries past the 50 listed are sent | Fixed `bda6907`: `lib/publish-check.ts` reads the page again every round, names the entry and says how far it got. Older entries are still checked, on purpose (they move up when a newer one goes), and `privacy.html` says so. Tried on the mock backend |
| 159 | HIGH | Reliability | On a stalled connection the profile editor, the status box and the chapter dialog stayed locked for minutes: the page read and the save had no time limit, and all three refuse to close while saving | Fixed `bda6907`: `withTimeLimit()` in `lib/retry.ts`, 15s. Tried on the mock backend in a browser and, for the read, an iOS 27.3 simulator |
| 160 | LOW | Accessibility | After a failed save, Escape did not close the dialog and Tab could leave it: the save button is disabled while it saves, which drops the focus to the page body, and the focus trap listened on the dialog only | Fixed `1c643dd`: in `useFocusTrap` the newest open dialog also answers a key pressed with nothing focused. Tried on the mock backend in a browser |
| 161 | MED | Reliability | The delete-entry, block and delete-account dialogs had no time limit either, so a stalled connection locked them as in 159 | Fixed `1c643dd`: `withTimeLimit()`, 15s, and 30s for deleting an account; `requireAuth()` is limited too. All three tried on the mock backend in a browser, the entry delete on an iOS 27.3 simulator |
| 162 | MED | Reliability | The composer had the same stall: it cannot be closed while it saves, and neither the save nor the content check on a public entry had a working time limit | Fixed `5efddb0`: `withTimeLimit()`, 15s a step. A new entry that got no answer is looked for on the next try and updated, not posted twice. Stalled edit, private and public entry tried on the mock backend in a browser; lost answer and stalled check on an iOS 27.3 simulator |
| 163 | MED | Header hover | `.icon-btn-hover` tinted 15% of its own text colour behind the label, which finding 108 missed: "Home" 3.86 classic-xanga, 3.99 cottage-core, 4.15 myspace-blue, 4.19 emo-dark, 4.23 grunge; "settings" 4.18 myspace-blue, 4.25 emo-dark | Fixed `73061dd`: an inset outline instead of a fill. Read back with a real hover on the mock backend, all 8 themes |
| 164 | MED | Settings | The panel could not scroll. At 812 × 330 "delete account" sat wholly below the cut; at SE size with 130% text the last 20px went | Fixed `73061dd`: `flex flex-col` frame with a `flex-1 min-h-0` scrolling body. Both sizes measured in a browser; largest text seen on the 17e |
| 165 | LOW | Edit profile | Three solid buttons on the public page tab (copy, view, save) and two on the profile tab | Fixed `73061dd`: save is the only solid one; copy, publish and choose avatar are outlined, view is a link. The unpublished state is code-read only |
| 166 | LOW | Sidebar | "share public page", an action, was a link identical to "open public page" beside it | Fixed `73061dd`: `.xanga-button-ghost`. Seen on the 17e |
| 167 | LOW | Sidebar | The gear on the avatar opened edit profile while the header gear opens settings | Fixed `73061dd`: the `person` icon, as in the header. Seen on the 17e |
| 168 | LOW | Links, app-wide | `.xanga-link` set 11px and, being unlayered, beat the `text-xs` beside it at about 20 sites; the minimum is 12px | Fixed `73061dd`: 0.75rem |
| 169 | LOW | Copy | Out of voice: "« Older Entries" / "Loading...", the block dialog, the missing and empty public pages, and "~ continue ~" on sign-up | Fixed `73061dd`: reworded. The empty public page is code-read only |
| 170 | LOW | Public page, sidebar | The profile song was bold though names are italic; the active chapter was weight 700 without the stroke, so it read as regular on classic-xanga | Fixed `73061dd`: italic `--text-subtitle`, and `.title-bold` on the row label |
| 171 | **HIGH** | Reliability, privacy | A profile save that got no answer was reported as failed though it may have landed, so a page could be online while the app showed it as private | Fixed `b4b9e6b`: the profile is read again and the answer comes from what is there. Seen on the 17e, mock backend |
| 172 | MED | Reliability | Two lost answers in a row posted one entry twice: the update branch never recorded the new text | Fixed `b4b9e6b`: updated by id. Three lost saves gave one entry on the 17e |
| 173 | MED | Public page | A page that failed to load offered only "try again", and the app has no back button | Fixed `b4b9e6b`: "~ go home ~", or "~ start ur own journal ~" signed out (tests only) |
| 174 | MED | Edit profile | ✕, a tap outside and the swipe did nothing during the checks, which can run past 45s, and nothing said why | Fixed `b4b9e6b`: they stop the checks; only the final write locks. Seen on the 17e |
| 175 | MED | Status box | A refused status could not be left on a phone: Escape was the only cancel, and leaving the box sent the text again | Fixed `b4b9e6b`: a ✕ button, and refused text is not sent again. Seen on the 17e |
| 176 | MED | Feed | Closing the composer after an unanswered save could drop a batch of older entries and send a scrolled feed back to the top | Fixed `b4b9e6b`: the newest page is merged in. Place kept in a 70-entry feed on the 17e; the "load more" race by tests only |
| 177 | LOW | Age check | It could say "verified" and stay on the age screen when the reload after it failed | Fixed `b4b9e6b`: `verifyAge`. Seen on the 17e with the reload stalled |
| 178 | **HIGH** | Accounts | An entry left open could appear for the next account that signed in on the same phone | Fixed `b4b9e6b`: the `journalOwner` block clears windows, entry and filters. Seen on the 17e |
| 179 | **HIGH** | Composer, edit profile | With the keyboard up the box being typed in was off screen on the SE at any text size, and on the 17e at the largest: 80pt of `scroll-padding` in a 71pt body | Fixed `b4b9e6b`: `scroll-padding` 0.5rem, and a textarea capped to the room left. Real taps on both. Left: tapping a low line of a long entry on the SE shows the cursor at the first key, not on the tap |
| 180 | **HIGH** | Edit profile, composer | At the largest text on the SE, 26pt of edit profile and 58pt of the composer were left above the keyboard, so typed text never showed | Fixed `b4b9e6b`: 68pt and 143pt. The subtitle and draft note hide while typing, and cancel and save share a row |
| 181 | **HIGH** | Toast | A message shown with the keyboard up sat behind it (795–850pt, keys from 543pt on the Pro Max), so a refused status gave no reason | Fixed `b4b9e6b`: `--keyboard-inset` counts. Seen on the 17e |
| 182 | MED | Status box | The first tap opened it without the keyboard: the focus effect ran before the box was on screen | Fixed `b4b9e6b`: `mode="popLayout"`. One tap, then typing, on the 17e |
| 183 | LOW | Public page | Signed in, its loudest button was "start ur own journal", which only went home | Fixed `b4b9e6b`: "go home" instead, and no sign-up card. Seen on the 17e, signed out on the SE |
| 184 | LOW | Composer | The writing box was last, under five optional fields: off the bottom on the SE, a sliver on the Pro Max | Fixed `b4b9e6b`: straight after the title |
| 185 | LOW | Largest text | "~ save changes ~" and "~ preview ~" left a lone ~ on a second line | Fixed `b4b9e6b`: no wrapping, and the disk icon yields to the words |
| 186 | LOW | Copy | "your" and "you" were still in ten visible lines: the empty journal (and its intro copy), the status prompt and its tooltip, the archive summary and search hint, the draft notice, the saved-entry toast, the theme hint, the avatar box | Fixed `541313f`: "ur" and "u". Screen-reader labels and system errors stay in plain English, as `/frontend` says |
| 187 | LOW | Code health | Code nothing used: a feed cache emptied before every read, the `Card` component, link previews that were never built, eleven messages and rules, two helpers, six CSS leftovers, `jsconfig.json`, two dev packages, the old splash in `generate-icons.mjs`; `chapterFiltering.test.ts` tested its own copy of the filter | Fixed `541313f`: removed; the filter is `utils/chapterFilter.ts`, used by the app and tested. Kept on purpose: the `VITE_SUPABASE_ANON_KEY` fallback, because both names build the same file, so the live build's name cannot be read from here, and a wrong guess takes the site down; the server's check on `embedded_links`, because the database still accepts them; Ctrl+N, because only some browsers reserve it |
| 188 | MED | Settings | Once signed in, nothing in the app linked the privacy policy, terms or support; the age gate does, once. Apple asks for the policy to be easy to reach in the app (5.1.1) | Fixed `2764b1f`: "help & fine print" in Settings, opened in the in-app browser. **Build 4 does not have it** |
| 189 | MED | Composer | "~ yes, discard ~" closed the window and left the draft on the device, to come back in the next new entry | Fixed `2764b1f`: keep it 4 later, delete draft or keep writing. Deleting also stops a waiting autosave; keeping stores the last words typed first |
| 190 | LOW | Composer | A quick thought could not be saved without a title | Fixed `2764b1f`: the title is optional and a blank one takes the entry's date. The same date is sent on a retry, because `usePosts` matches a retry by title and text |
| 191 | LOW | Public page | Formatting showed as its symbols (`**bold**`) | Fixed `2764b1f`: `MarkdownContent forVisitors`. Pictures become their description and links plain text with the address, so nothing a writer picks loads or opens |
| 192 | LOW | Phone layout | The first entry started 60% of the way down a 375 × 812 screen | Fixed `2764b1f`: 45%. The status shares one row with settings and log out, and the gaps are smaller. Desktop unchanged |
| 193 | LOW | Reading | In the writer's own feed, a blank line between paragraphs does not show: `.prose` gives paragraphs no space. The public page has its own rule | Fixed `d0873a6`: one rule in `.prose`, for the feed, the opened entry, the preview and the public page. It reaches direct children only, so `.prose` must sit on the text itself. No cards overlap while scrolling 24 entries: the feed measures each one |
| 194 | MED | Composer | Saving an edit to any entry deleted the new-entry draft someone had chosen to keep | Fixed `d2a5f8a`: only a new entry's save clears the draft |
| 195 | MED | Composer | An untitled entry could post twice: a lost reply before midnight, then a second try from a reopened composer, went out under a new date | Fixed `d2a5f8a`: the date it was first tried under is kept in the draft, and the preview shows the same one |
| 196 | LOW | Composer | Drafts: a cleared one came back if closed within half a second, one with only a mood or song closed without the question, and a kept one forgot it was public | Fixed `d2a5f8a`: one test for "has anything in it", used for the question, the autosave and closing; the draft stores the public setting |
| 197 | LOW | Account | Deleting the account left the unfinished entry on the device | Fixed `d2a5f8a`: `forgetDraft` (`lib/drafts.ts`), once the server confirms |
| 198 | MED | Moderation | Markdown let a listed word or address past the filter: bold marks or a character code inside it are gone once the page draws it | Fixed `d2a5f8a`: `moderateEntry` also checks the text as visitors read it, and that version goes to the server. No change to the edge function |
| 199 | MED | Public page | Typed words vanished or changed: `[mood]: happy`, `<rant>`, paragraphs with an indent (a code box) and the stars in `~*~` | Fixed `d2a5f8a`: `lib/entry-markdown.tsx` turns those rules off, in the feed too, so the writer sees what visitors see. Reference links (`[a][1]`) went with them |
| 200 | LOW | Public page | A picture with no description left an empty card, some addresses printed twice, entries cut at 500 characters ended in stray marks, and indents and line breaks in lists were lost | Fixed `d2a5f8a`: "(picture)", one address, the open mark taken off, and the spacing kept |
| 201 | MED | Public page | If the Markdown file would not load, the whole page went down with it | Fixed `d2a5f8a`: the words show unformatted |
| 202 | MED | Header | On a phone the status box's ✕ sits where logout comes back, so a second tap signed the person out | Fixed `d2a5f8a`: settings and logout ignore taps for 0.6 s after the box closes |
| 203 | LOW | Header | The top row read in the wrong order, the status itself was never read out, and a long status was cut to half a line | Fixed `d2a5f8a`: the page order follows the drawn order at both widths, the label carries the status, and a phone gives it two lines |
| 204 | LOW | Reading | `###` headings were smaller than the text under them in an opened entry and on the public page | Fixed `d2a5f8a`: larger sizes under `.prose-reading` |

Findings 45–153 lifted the count from 41 to 150 (numbers 40–42 unassigned).

### Findings 38 and 39 — card titles on the header gradient

Fixed by moving the token, per your call — `#e5007c` → `#7d1a4d` on
classic-xanga (4.77 gradient / 9.87 card-bg) and `#3399ff` → `#66b2ff` on
myspace-blue, a dark theme, so lighter (5.25 / 8.31). **All eight themes now
clear 4.5 on both surfaces; worst value anywhere is 4.53.** Only the title text
moved; the accent still fills chips, buttons, borders and the FAB.

Both findings nearly shipped a still-failing value: a candidate was costed at
4.17 against 3:1, two paragraphs after establishing the bar was 4.5, and the
Phase 10 sweep also used 3:1. **State the threshold once, then compare against
that number every time.**

### Finding 36 — reactions never worked

    42P17: infinite recursion detected in policy for relation "post_reactions"

Caught by temporarily replacing `toUserMessage` with the raw error — the generic
toast is what hid this for two months. The INSERT policy counted the caller's
recent rows in the table it guards, so evaluating it re-entered the table's
SELECT policy; Postgres raised and no insert ever landed. Fixed in
`20260901000000_fix_post_reactions_policy_recursion.sql`: the count moved into a
`SECURITY DEFINER` function that takes the user id as an argument, so it cannot
count another user. Verified end to end on device.

Ruled out on the way, so nobody re-walks them: the ownership clause, the block
check, the rate limit genuinely tripping, the emoji `CHECK` (codepoint-identical,
`❤️` is `U+2764 U+FE0F` on both sides), column drift, a duplicate key.

### Cold-launch deep link — `0a3db5c`

Recorded for the **method**. `getLaunchUrl()` is async and set the hash between
the initial render reading it and the `hashchange` listener attaching; retrying
the same URL then hit `routeDeepLink`'s identical-hash bail. Isolated with
`#/u/<name>`, which shares the router and listener but needs no auth, so a
failure could only be the mechanism. Four results, one explanation: cold fails;
warm same hash fails; warm different hash works; cold works after the fix. One
run was contaminated (the app had been signed out) and was discarded, not
counted.

---

## Dismissed — looked at, deliberately not filed

| Surface                             | Impression                         | Why dismissed                                                                                                                                                                                                                              |
| ----------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| scene-kid title                     | Looked muddy                       | Measured **14.3:1** at its brightest stops. The muddiness is `.xanga-title`'s retro text-shadow doing its job                                                                                                                              |
| cottage-core headings               | Looked muddy                       | Measured **8.04** and **7.28**                                                                                                                                                                                                             |
| `EmptyState` date                   | `toLocaleDateString('en-US', ...)` | Looks like finding 32 and is not: this is the diary-page header, where the long form is the point and pinned `en-US` makes it unambiguous. Do **not** convert it to `formatDate`                                                           |
| Entry detail metadata               | "The metadata colours are wrong"   | A misdiagnosis. The flatness was a missing size tier, not colour; fixing colour first (`83be72e`) had to be partly reversed in `95aa9bb`                                                                                                   |
| `AgeVerification`                   | No focus trap, no `role="dialog"`  | It is a top-level early return with nothing behind it for focus to escape to. A trap would be redundant and `dialog` semantically wrong                                                                                                    |
| Floating button over a card at rest | Covers a sixth reaction mid-feed   | A scroll moves it, and at max Dynamic Type the bar wraps clear. The one place scrolling could not free it — the **last** post — was finding 59. The toast overlap was filed (35) because a transient that steals taps cannot be moved away |

## Deferred — seen, not filed

| Surface         | Observation                                                                                                                                                                                | Why deferred                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Public profile  | `~ report entry ~` gets its own full-width footer bar on every card — on a stranger's page, the loudest control                                                                            | A Guideline 1.2 compliance control; not worth re-tiering a reporting affordance for style before submission                 |
| Public profile  | `start your own journal` appears twice — in the profile card and the footer CTA card                                                                                                       | Removing a conversion CTA is a product decision, not a hierarchy fix                                                        |
| `ui/Button.tsx` | Imported nowhere. Its `danger` variant is `--accent-secondary` text on a 15% tint of itself (finding 89's pattern), and its non-primary variants are bold title font without `.title-bold` | Dead code, nothing rendered it. **Deleted 2026-10-22** rather than fixed: every button styles itself with the theme classes |

## Blocked — cannot be reached from this session

Nothing at present. The desktop sidebar (`hidden lg:block`) used to be listed here. Since
2026-10-18 it is reachable on the dev server at 1280 once you sign in, and finding 29's
lowercase labels, the active chapter and finding 103 were all seen there.

## Adversarial reviews

`/adversarial-review` starts from the latest line here.

- **2026-09-19** — code from 2026-09-17/18 (`92ef0c2`…`eee02de`). Findings 63–66,
  all fixed. Held up: delete-account can only email the caller; deletion is
  atomic; report reasons are constrained in prod; CORS does not echo unknown
  origins; the curtain cannot stick and is static under Reduce Motion.
- **2026-09-19** — chosen usernames (`8b3e88d`, migration `20260919000000`).
  Findings 67–71, all fixed; the client-side profile fallback also stopped
  deriving usernames from the email. Held up: lowercase enforced end to end;
  availability returns a boolean only; username changes orphan nothing (blocks,
  posts, reports are id-keyed; post author is typed text); emails escape
  usernames; older generated names still save untouched.
- **2026-09-23** — username tombstone and cooldown, confirmation-email handle,
  resend button, sign-in link tiers (`ba82639`…`0a81c5c`). Findings 72–75, all
  fixed. Held up: the email escapes markup (GoTrue `html/template`); resend and
  sign-in do not reveal which addresses have accounts (GoTrue answers unknown
  and confirmed alike; "not confirmed" needs the right password); clients
  cannot write `username_history`; a retired name at sign-up falls back rather
  than failing; a repeat sign-up cannot change metadata. Not filed: two
  simultaneous renames to one name could misattribute a tombstone. Noted, out of
  scope: 30 auth emails/hour project-wide and no captcha.
- **2026-09-24** — the 72–75 fixes (`4a084c1`), on the iPhone 17 (signed out)
  and against prod. Findings 76–77, both fixed (76 once the migration ran and the hook was switched on). Held
  up: sign-in at max Dynamic Type keeps its three tiers with nothing clipped;
  only `SignUpForm` reaches sign-up, and it validates and lowercases, so the
  hook cannot refuse a real user; the cooldown message parses both the old and
  new database formats; a numeric username only fails the sender's own sign-up.
- **2026-09-30** — code since `4a084c1` (`2de4d1a`…`d0a8178`: email template
  bypass, dead-link messages on the web, terms acceptance, one "session
  expired" message, three-step setup, composer field errors), on the SE and
  against prod. Findings 80–83, all fixed (83's migration run the same day). Held
  up: on the web the dead-link error leaves the URL before supabase-js reads it
  (its lock awaits first), so nothing handles it twice, and `#/u/name` never
  parses as an error; the pending message waits until a branch with the toast
  layer mounts; "session expired" still reports a later expiry, because
  supabase-js sends `SIGNED_IN` on every return while the session is valid; the
  terms migration is live (7/7 accepted) and the sign-up hook is on; the
  composer's required check matches `validatePostInput`, and none of prod's 11
  entries has a blank title or body; setup cannot be dismissed, its save and
  skip are disabled while saving, its pic picker uploads nothing, and its
  toasts sit above the panel. Not filed: "skip 4 now" drops a pic already
  chosen on that step — read as what skip means.
- **2026-10-16** — code since `d0a8178` (`1eb335f`…`c0fd392`: unsaved profile
  edits, free rename, newer-iPhone and /frontend fixes, RLS and helper grants,
  local log out, chapter privacy pair, theme rename, xanga copy). Findings
  95–99, all fixed in `0242c82` (99's migration run the same day). Prod could
  not be queried from that session. Held up: an unchanged profile row still
  clears the error and the first load still applies the theme; the resume
  check suppresses only network errors; the free rename off an assigned name
  cannot be farmed (no history rows, an id suffix nobody picks in advance);
  the avatar editor saves the pick only while the picker is open; the age
  select still parses a string; theme names are display-only (ids unchanged,
  nothing looks a theme up by name); exactly one chapter-privacy control at
  every width; a failed privacy save leaves the pair on the real state.
- **2026-10-22** — code since `c0fd392` (`0242c82`…`b58d9e2`: the 95–99 fixes,
  the duplicate username constraint dropped, named blocks in the safety tab,
  contrast and copy passes 100–112, reactions honour blocks 113). Findings
  115–117, all fixed the same day (115–116 by `20261022010000` and `251d775`,
  117 by `b11b9ed`).
  The review itself was read-only: nothing written to prod. Held up: the
  rate-limit helpers' only callers in prod are the two INSERT policies, both
  passing `auth.uid()`; no prod function names `profiles_username_key`;
  reactions are inserted straight into the table, so 113's policy always
  applies; `get_blocked_users` is not anon-callable and its names render as
  text; every chapter-privacy control goes through
  `requestChapterPrivacyToggle`, and its lock cannot stick (`updateProfile`
  always returns); a private profile un-hides a chapter without asking, since
  it has no public page; a failed log out clears the deliberate-sign-out flag
  and supabase-js keeps the session; the email footer only changed colour, and
  `notify-report` still escapes its link.
- **2026-12-16** — code since `b58d9e2` (`2742989`…`04a912d`: the 115–117 fixes, empty private
  chapters pruned, avatar credits, public song and mood, keep-awake workflow, UIScene
  lifecycle, Capacitor 8.6.3, iPad insets, splash, copy). Findings 118–120, all fixed the same day
  (118 by `20261216000000`, 119 by `2fabe39`, 120 by `cb2e15b`). Held up: prod's `get_user_chapters` has no `LIMIT` and counts private entries,
  so pruning never reads a chapter as empty while it has entries, a failed fetch prunes
  nothing and a failed edit stops before the prune; the song link is built from the parsed
  11-character id, never the stored text; mood is a fixed select and moderation is
  client-side for every field, so it adds no bypass; "every entry starts private" is true
  (fresh composer, drafts keep no privacy); `posts` has exactly two INSERT policies, so its
  42501 is the limit; the workflow's `idle_days` is a numeric compare from write-access
  dispatch only; no prod profile used Glass. Not covered: the iPad insets only ever grow,
  so a window resized by the enlarge button may keep stale space (iPadOS 27.3 simulator).
- **2026-12-19, code audit** — AI slop and current best practice for React 19, TS 5.9, Vite 7,
  Tailwind 4, Supabase, Capacitor 8 and accessibility, across `src/`, `supabase/` and `public/`.
  Findings 121–125, all fixed in `258335f`. Skipped by the user: two copy findings (the
  moderation messages' corporate voice, "sign in 2 continue ur journey"). Left: leaked-password
  protection (Pro plan) and the React Compiler (optional). Not covered: no successful save, edit,
  delete, reaction, report or account deletion was run in the app after the changes.
