# TabOrbit

TabOrbit is a Chromium extension that keeps recently used tabs near the centre, left, or right of the tab strip. It reacts to tab events rather than continuously polling the browser.

**Current branch: v1.13.0 RC.** Private release candidate, not a public store release.

## Features

This is the full feature list for the private release candidate.

### Idle-tab sleep
- A **Sleeping** label marks tabs already unloaded by Chrome. They remain in the same position and reload when selected.
- Expand **Idle-tab sleep** beside Open tabs and choose **Sleep after 1 hour** for an individual background tab. Nothing is scheduled by default. Revisit, navigate, or cancel the tab to clear its timer.
- Use only on pages you can safely reload. A reload can lose unsaved edits or other work. TabOrbit skips active, pinned, grouped, audible, loading or browser-protected tabs. TabOrbit does not idle-discard in an active Stage or demo review, or discard tabs in the Stage queue. This does not override Chrome’s own Memory Saver.
- Pending requests are browser-session only and contain tab IDs and deadlines, not URLs or page contents. The native `alarms` permission schedules the requested idle check without continuous polling.

### Tab arrangement

| Mode | Behaviour |
| --- | --- |
| **Stable Centre** (default) | Moves only the active tab toward the middle of its eligible tab segment, and only when it is outside the centre tolerance. |
| **Adaptive Centre** | Moves only the active tab. Where there are two middle positions, it favours the one that keeps recently used neighbours closer. |
| **Strict Recency** | Reorders a cluster around the middle by recency and can move multiple tabs. Tabs outside the cluster keep their relative order. |
| **Smart Focus** (alpha) | Moves only the active tab. It scores neighbours using recency, decaying visit frequency and opener relationships. It adjusts how many neighbours it considers and gives the centre more tolerance when it detects an active cluster. |
| **Move to Front** | Moves the active tab to the left edge of its eligible segment. |
| **Move to Back** | Moves the active tab to the right edge of its eligible segment. |

### Timing and working area

- **Focus duration:** 0–10 seconds in 0.5-second steps (default: 2 seconds). Use the slider, type a value, or choose **Instant**, **1s**, **2s**, **3s**, **5s**, or **10s**.
- **Centre tolerance:** 0–5 tab positions around the middle (default: ±1). Stable and Adaptive respect the selected range; Smart Focus can widen it. Strict Recency does not use it.
- **Recent cluster size:** Choose 5, 7, 9, 15, or all eligible tabs for the non-Stable centre modes (default: 9). In Adaptive and Smart Focus this sets a limit for the recent neighbours considered, rather than a number of tabs to move.
- **Rapid switching:** A newer activation cancels the previous pending move. Switching away from the browser also cancels a pending move.

### New tabs

- **Smart foreground placement:** On by default. Applies when a new tab opens in the foreground. Background tabs are not moved on creation; they can still be arranged when you select them later.
- **Front / Back:** Put a new foreground tab at the first or last eligible position, independent of the regular arrangement.
- **Tabs with an opener:** Optionally override the standard new-tab position for a new foreground tab whose opener the browser identifies. Otherwise, the standard setting applies. The default inherits the standard setting.
- **Centre:** Insert the new tab toward the middle of its eligible segment.
- **Beside opener:** Place the tab next to its opener when both are in the same eligible segment; otherwise fall back to the current arrangement direction.
- **Follow arrangement:** Use the current centre, left, or right direction for the new tab.
- **Chrome default:** Leave foreground creation in the location chosen by the browser.
- **Smart Focus new-tab option:** Uses the opener and recent tab activity to find a place for a new foreground tab, independently of the ordinary arrangement setting.
- **Bypass focus delay:** On by default for new foreground tabs. Turn it off to use the normal focus duration.
- **New centred tab:** Create directly at a safe insertion point via the popup or `Alt+Shift+T`. If the active tab is pinned or grouped, or TabOrbit is paused, the new tab opens at the end instead.

### After closing a tab

In Settings, **After closing a tab** controls which tab is selected when you close the active tab:

- **Browser default** (default) leaves the browser in charge.
- **Last used tab in this window** returns to a recently selected tab if TabOrbit observed enough activity in that window.
- **Opener when known** selects the tab that opened the closed tab when the opener is known, still open, and in the same window.

When TabOrbit is paused or the tab, target, or event order is unclear, the browser keeps its choice. Background-tab and window closures are ignored, and a subsequent selection takes priority. The feature uses only short-lived tab IDs and opener relationships. It does not close tabs for you.

### Safeguards and undo

- **Pinned tabs:** Never moved by TabOrbit.
- **Tab-group boundaries:** Moves stay within the active tab’s group or contiguous ungrouped segment. Turn on **Skip grouped tabs** to leave grouped tabs untouched.
- **Window isolation:** Arranges the focused window only. Background-window activations do not reorder it.
- **Manual-move protection:** On by default. A manually moved tab is protected for 30 seconds; Strict Recency also avoids rearranging a segment with a protected tab.
- **Movement cooldown:** Off, 3, 5, or 10 seconds (default: 3). Limits repeated automatic movement of the same tab during ordinary activation.
- **Startup grace period:** Best-effort 10-second pause in automatic movement on browser startup.
- **Safe movement:** The extension checks that the active tab, window and tab segment are still eligible before moving. It can briefly retry if the browser is busy with a tab drag.
- **Move this tab once:** Use **Front**, **Centre**, or **Back** in the toolbar to move just the current tab within its eligible section, without changing your arrangement. This explicit action also works while automation is paused and can be undone.
- **Better Undo:** Undo up to eight recent actions in the current window, including a whole Strict Recency rearrangement with one Undo. History expires after 10 minutes or a worker restart; Undo stops if tab order or group boundaries no longer match.

### Controls, preferences and privacy

- **Per-window rules:** Choose **This window → Arrangement for this window** in the popup to inherit the default, choose a mode, or disable automatic placement for that window. Rules last until the window closes or the browser restarts. Manual moves and Undo remain available.
- **Timed pause:** Select **Pause for 15 minutes** to temporarily stop automatic movement and focus changes across windows. The popup shows the expiry and lets you end the pause early. The separate manual pause stays in effect until you turn it off.
- **Why a tab did or didn’t move:** The popup reports one current-tab reason, such as pinned, paused, opted-out window, or within centre tolerance. It never reads titles or URLs or keeps a history of these explanations.
- **Last tab:** Switch to the previously active tab in this window without rearranging either tab or changing the current Stage step. Use **Last tab** in Quick actions or assign **Back to last tab** at `chrome://extensions/shortcuts`. This feature stores only the last two tab IDs per window, in browser-session storage.
- **Toolbar popup:** Left-click for Stage, a centred tab, pause, Front/Centre/Back, or Undo. Expand **This window** for its temporary arrangement and the current-tab explanation. Right-click is Chrome’s extension menu.
- **Settings:** Opens in a full tab with section navigation and a single column of panels: Arrangement, New tabs, Focus & safety, Backup & reset, and current keyboard shortcuts. Change focus delay, tolerance and other defaults there.
- **Pause/resume:** Also available in Settings and via `Alt+Shift+R`. The toolbar badge shows **OFF** while paused. Shortcut bindings can be changed at `chrome://extensions/shortcuts`.
- **Full Settings:** Includes precise duration, presets, cluster size, grouped-tab handling, new-tab placement, delay bypass, after-close focus, manual protection, cooldown, and **Reset defaults**. The sliders preview changes as you drag; preferences are saved when you commit a change.
- **Settings backup:** Export or restore your preferences with a local JSON file. Backups do not contain tabs, URLs, or browsing history. Review the backup before selecting **Restore settings**.
- **Browser-managed settings:** Popup and Settings share preferences through the browser’s extension settings storage.
- **Minimal data and permissions:** The extension uses `storage` for settings and `sidePanel` for the persistent Stage controls, plus `alarms` for scheduled idle checks. The side-panel permission does not give TabOrbit access to websites. Stage has an optional browser permission for displaying tab titles. It reacts to browser events rather than polling continuously. Placement uses tab IDs and relationships, not page titles or URLs. It has no analytics, telemetry, or persistent browsing activity log.
- **Short-lived focus state:** Adaptive and Strict use browser-session recency. Smart Focus keeps up to 128 scored tabs per window in browser-session storage. It survives a worker restart in the same browser session and clears when the window closes.

### Stage: present from open tabs

Choose **Open Stage side panel** next to **+ New centred tab**. **Add this tab** and **Start Stage** sit together at the top of setup. The panel stays available as you switch tabs, so no need to reopen the popup to click Next. Stage setup is available only in the side panel. The side panel highlights your current tab and reveals it in the tab list when opened. Use **Add this tab** as you browse, or tick multiple tabs and drag or use the arrow buttons to order them. **Find current tab** repositions the list on demand without switching tabs. Long tab names stay on one line in Stage and its lists; hover to see the full title. The presentation view keeps controls visible, shows the next available step, and shows **Back to Demo** only off-script. Select **Start Stage** to jump to step 1 in Presentation order, not the leftmost browser tab. If a queued tab disappears before starting, use **Replace with current tab**, **Remove step**, or **Remove unavailable steps**. During a presentation, **Skip to step** shows the destination if an upcoming step is unavailable. The live panel shows progress and brings **Back to Demo** forward when you detour. **End Stage** restores the window’s normal automatic placement and after-close focus. Stage does not hide tabs from screen share.

The **+ New centred tab** button is at the top of the popup. It creates a tab without adding it to the Stage queue. **Automatically place new tabs** is a separate setting for foreground tabs opened normally.

The queue supports up to 32 open tabs per window and lasts until that window closes or the browser restarts. It stores tab IDs only, not URLs, titles, or browsing history. Use numbered tabs without granting access, or select **Show tab titles** and approve Chrome’s optional Tabs permission. This browser permission also makes URLs available to extensions, but TabOrbit does not read them or save titles. **Hide tab titles** removes the permission. If a queued tab closes or moves windows, navigation skips it. `Alt+Shift+D` is the suggested Next shortcut; configure it and the separate Back to Demo shortcut at `chrome://extensions/shortcuts`.

### Browser limitations

TabOrbit can choose an insertion index but cannot control the native tab strip’s scrolling or guarantee exact on-screen centring. Browser-restored tabs are not always distinguishable from new ones, so startup protection is best effort. Automatic tab closing, independent tab sleeping, and full related-tab clustering are not implemented in this candidate.

## Development and verification

- [Installation and configuration](docs/README.md)
- [v0.9.0 Alpha notes](docs/ALPHA-0.9.0.md) and [historical release notes](docs/RELEASE-NOTES.md)
- [v0.9.1 upgrade check](https://github.com/StanTCL/taborbit/actions/runs/47317176291) verified that the extension ID and saved settings survived an upgrade from v0.9.0 in Chromium. This is historical evidence, not RC browser validation.

## Distribution

The RC is delivered as a private GitHub Actions ZIP with a SHA-256 checksum and documentation. The RC uses code checks and ZIP validation, not a new Chrome or Edge test. This is the private candidate for the first stable version. Store submission and publication are separate.

### Private pilot: Open demo

In the Stage side panel, build a queue, then expand **Saved demos → Save as demo**. If needed, allow optional Tabs access to review the URLs; check only what you want to save. Only selected HTTP(S) URLs and the demo name are stored on this device in this browser profile. No cloud sync, export, notes, or payment. Do not save links with credentials, tokens, or private class data.

Select a saved demo and **Open demo**. It opens a separate browser window without starting Stage. Select **Review in new demo window**, then check the opened pages and any redirects or URLs that could not be verified. You can explicitly use the opened tabs for this session or adjust the queue. Press **Start Stage** separately. **Remove saved demo** removes the stored copy but does not close tabs. Normal Stage queues still use IDs only.
