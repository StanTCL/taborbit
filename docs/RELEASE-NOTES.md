# 1.13.0 RC (private candidate)

- Mark tabs Chrome already unloaded as Sleeping. Schedule optional one-hour sleep per eligible background tab from the side panel.
- Keep Stage, queued demo tabs and unsafe tab states out of TabOrbit’s discard path. No blanket rule or new website access. The new `alarms` permission only schedules explicitly armed tabs.

# 1.12.2 RC (private icon fix)

- Restore the black-and-white Orbit icon from the preview, including its manually paused variant.
- Open demo, saved demos, Last tab, and permissions are unchanged.

# 1.12.1 RC (private pilot)

- Rename Saved lessons, Save as lesson, and Open lesson to Saved demos, Save as demo, and Open demo.
- Keep saved items, permissions, and the separate Start Stage action unchanged.

# 1.12.0 RC (private pilot)

- Save as lesson previews the exact URLs you choose to save locally.
- Open lesson opens a separate normal window and prepares a queue without starting Stage. The ready check distinguishes changed pages, loading tabs, and URLs it cannot verify.
- No new required permission, no cloud sync, no commercial features or public release.

# 1.11.0 RC (private candidate)

- Last tab switches to the previously active tab in the same window without rearranging the strip or advancing Stage.
- Assign Back to last tab in Chrome’s extension shortcuts. Existing suggested keys are unchanged.
- Keeps two tab IDs per window in session storage, with no title or URL access added.

# 1.10.2 RC (private candidate)

- Open Stage and New centred tab are side by side in Quick actions. Manual and timed pause are grouped separately.
- Add this tab and Start Stage sit together at the top of setup. Find current tab is next to the tab list and reveals the list if it is out of view.
- No new permissions, settings, or public release.

# 1.10.1 RC (private candidate)

- Stage’s current, queued, and upcoming tab labels fit on one line and show the full label on hover. List controls and navigation keep their position with long titles.
- Detour-only controls sit below the fixed navigation rows. No new permissions or public release.

# 1.10.0 RC (private candidate)

- The toolbar has one Stage entry point, Open Stage side panel. Set up and run Stage in the side panel only.
- Replace a missing setup step with the current unqueued tab, remove a step, or remove all unavailable steps before starting. During a presentation, the Next or Previous button names the destination when it skips unavailable tabs.
- Keyboard focus stays on available controls when reaching the end of a queue, returning from a detour, or ending Stage.
- No new permissions or public release.

# 1.9.0 RC (private candidate)

- Stage highlights and reveals the current tab when you open the side panel. Use Find current tab to locate it again without changing the active tab or interrupting list editing.
- Add this tab appends to the queue and shows its step if already added. The start cue shows the first tab and explains how to recover when it closes or moves.
- The dedicated Stage section no longer collapses. During a presentation, it shows progress and the next open step, and only shows Back to Demo when you go off-script. The toolbar disclosure is unchanged.
- No permission changes. This candidate uses browser-free regression and package checks.

# 1.8.0 RC (private candidate)

- Open Stage side panel once to keep setup and presenter controls available across tab changes. Next, Previous, Back to Demo and End Stage stay within reach.
- The popup still offers a fallback and shows the current Next shortcut when assigned. Stage remains session-only and window-local.
- Adds the browser side-panel UI permission, not website or browsing-data access. No public release.

# 1.7.2 RC (private candidate)

- Start uses the exact visible Presentation order and confirms that Chrome selected its first tab. A stale order, missing first step, or unexpected activation is reported instead of silently starting on another tab.
- Distinguish Chrome tab-strip positions from presentation step numbers. Show the first step and offer to remove missing tabs.
- No new permissions or browser acceptance run. Private build only.

# 1.7.1 RC (private candidate)

- Keep Stage and per-window controls available when the toolbar popup temporarily changes the browser’s reported focus. The fallback is limited to a verified popup bound to the last active normal browser window; stale popups and hotkeys still cannot act across windows.
- Show the actual Stage read error in the Stage panel. No permission or settings changes; no browser acceptance run or public release.

# 1.7.0 RC (private candidate)

- Switch both screens from glass to a monochrome, brutalist UI: bold headings, square controls, ruled panels and inverted navigation.
- Retain the wider toolbar popup and single-column Settings. Both follow the browser’s light/dark preference without introducing colour.
- Preserve commands, permissions, saved preferences and all existing tab behaviour. No browser acceptance run or public release.

# 1.6.0 RC (private candidate)

- Widen the left-click popup from 380 CSS px to a 520 CSS px preferred width. Give quick actions larger buttons and a distinct blue glass panel.
- Replace the Settings bento grid with a section navigator and a single column of full-width controls. Arrangement no longer competes with an adjacent card.
- Refine the frosted light and dark surfaces, highlights, spacing and rounded controls. Keep the accessible focus, contrast and reduced-motion fallbacks.
- No new permissions, migration, browser acceptance run, or public release.

# 1.5.0 RC (private candidate)

- New glass-inspired popup and full-tab Settings with light and dark themes, visible keyboard focus, and high-contrast and reduced-motion support.
- Left-click for quick actions; use This window for temporary arrangement and placement explanations. Right-click remains Chrome’s extension menu.
- Settings groups arrangement, new tabs, focus and safety, backup and reset, and live keyboard shortcut assignments.
- No preference migration, new permissions, or change to the tab movement engine. No public release or browser acceptance testing.

# 1.4.0 RC (private candidate)

- Set up Stage in one panel: tick open tabs, drag the queue into order, or reorder with keyboard-accessible buttons.
- See the current presentation step and get a prominent Back to Demo action on detours.
- Optional Chrome Tabs permission displays titles without storing them. Numbered tabs work without it; TabOrbit does not read URLs.
- One-click **+ New centred tab** at the top, with clearer automatic-placement wording. Opening a new tab does not add it to the Stage queue.
- No public release, saved decks, or browser acceptance testing.

# 1.3.0 RC (private candidate)

- Added an opt-in Stage prototype: queue open tabs in one window, present in order, and return to the current step after a detour.
- Automatic placement and after-close focus are suspended in the presenting window while Stage is active. Other windows keep their settings. No stored URLs, no saved decks, no new permissions or browser testing. No public release.

## 1.2.0 RC (private candidate)

- Added bounded per-window Undo, including one-step reversal of whole Strict Recency rearrangements. History is temporary and invalidated when it is unsafe to reuse.
- Added current-tab placement explanations in the popup. Explanations reflect both timed pause and window opt-out where applicable, and are not saved as browsing history.
- Includes v1.1 window rules and timed pause. Browser-free checks only; not a public release.

## 1.1.0 RC (private candidate)

- Added per-window automatic arrangement and opt-out rules that inherit the default unless changed.
- Added a 15-minute timed pause, independent of manual pause. Manual moves and Undo still work.
- Regression checks cover pause taking precedence over window rules and resuming the eligible window’s rule after expiry. No new permissions or browser testing. No public release.

## 1.0.0 RC (private candidate)

- Carries forward the verified v0.9.14 features: Front/Centre/Back arrangement and one-shot moves with Undo, optional after-close focus, settings export/restore, and an optional separate setting for tabs with a known opener.
- No runtime feature changes from the v0.9.14 readiness baseline. The review checks compatible settings backups, consistent defaults, manifest scope, version ordering and the exact package. It does not verify a live browser install.
- Private ZIP only. No tag, store submission, or public release.

## 0.9.14 RC (private candidate)

- Added an optional separate placement for new foreground tabs with a browser-identified opener. Tabs with no known opener and existing installations keep the standard setting.
- Settings backups include this preference. No new permissions or URL access.

## 0.9.13 RC (private candidate)

- Added local settings export and explicit restore under Settings. The backup contains only supported preferences, never tabs, page titles, URLs, or browsing activity. Invalid backups do not change settings.
- Includes one-shot movement and optional after-close focus from v0.9.12. No public release.

## 0.9.12 RC (private candidate)

- Added opt-in **After closing a tab** focus: Browser default, Last used tab in this window, or Opener when known.
- Retains the **Front / Centre / Back** one-shot controls and existing automatic arrangement modes.
- Leaves the browser’s choice in place if the target or event ordering is unclear, or if a newer selection intervenes. No new extension permissions.
- Browser-free code and package checks only. No native Chrome or Edge validation or public release.

## 0.9.11 RC (private candidate)

- Added one-shot Front, Centre and Back toolbar buttons with Undo. They do not change the saved tab arrangement or cross the current tab’s eligible section.
- The private ZIP now includes the full offline feature guide and a per-file checksum inventory.
- Browser-free code and package checks only. Not a public release.

## 0.9.10 RC (private candidate)

- Renamed the existing Left and Right arrangement modes to **Move to Front** and **Move to Back** in the toolbar and Settings. Existing saved modes keep working.
- Added explicit **Front** and **Back** choices for new foreground tabs, independent of the normal arrangement. Both preserve pinned tabs and tab-group boundaries.
- Verified with browser-free checks. No public release.

## 0.9.9 RC (private candidate)

This candidate carries forward the v0.9.1 Alpha Smart Focus improvements with no changes to extension code, storage keys, or permissions. It restores the full feature guide, updates the install and upgrade instructions, and adds browser-free code and package checks for the private RC ZIP.

For an unpacked upgrade, replace the files **in the existing extension folder** and reload the existing entry. Do not remove the extension or switch folders if you want to keep the existing extension identity and settings. Keep the previous ZIP on hand in case you need to restore it. Browser install and upgrade tests were not repeated for this candidate; the earlier v0.9.1 Chromium run is historical evidence only. No public release or store submission.

## 0.9.1 Alpha (private test build)

- The Smart Focus new-tab option now scores opener and recent-tab history, independent of your usual centre, left, or right arrangement.
- Smart Focus keeps its bounded per-window working set across extension worker restarts within the same browser session. It is cleared when the window closes and is not a persistent browsing log.
- Browser regression coverage includes actual worker restart, opener-aware foreground placement, pinned tabs, group boundaries, and inactive windows.
- This is a private pre-release, not a store release. Chrome and Edge install/upgrade acceptance is still distinct from bundled Chromium CI.

## Earlier development packages

# 2.1.0
- Added smart foreground new-tab placement and optional immediate bypass.
- Added Alt+Shift+T direct creation at a safe centre index.
- Added Adaptive Centre, a single-move heuristic that chooses the better of two middle positions; it does not fully sort the recent cluster.
- Preserved settings, sliders, pinned/group protections and existing modes.
- Regression tests: 31,300 existing ordering cases, 30,300 adaptive cases, two adjacent target cases and mocked settings/background tests.
- Native viewport centring and precise session-restore classification remain limitations.

## 2.2.0
- Toolbar popup with pause, arrangement, duration/tolerance sliders, smart new tabs, centred creation and undo.
- Manual moves protected for 30 seconds; configurable per-tab cooldown (default 3 seconds).
- Direct creation and undo share the movement queue; startup event suppresses automation for 10 seconds.
- Undo restores the last individual eligible move, not an entire strict-mode rearrangement. Temporary safeguards and undo are worker-memory only and reset on worker suspension. Chrome native viewport remains outside extension control.
- Existing ordering/settings/background mock suites passed; native browser test did not complete.
