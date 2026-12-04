# TabOrbit

TabOrbit is a Chromium extension that keeps recently used tabs near the centre, left, or right of the tab strip. It reacts to tab events rather than continuously polling the browser.

**Current version: v0.9.0 Alpha.** For development and local testing, not a public store release.

## Features

This is the full feature list for **v0.9.0 Alpha on `main`**. Later changes are listed separately under Development and verification.

### Tab arrangement

| Mode | Behaviour |
| --- | --- |
| **Stable Centre** (default) | Moves only the active tab toward the middle of its eligible tab segment, and only when it is outside the centre tolerance. |
| **Adaptive Centre** | Moves only the active tab. Where there are two middle positions, it favours the one that keeps recently used neighbours closer. |
| **Strict Recency** | Reorders a cluster around the middle by recency and can move multiple tabs. Tabs outside the cluster keep their relative order. |
| **Smart Focus** (alpha) | Moves only the active tab. It scores neighbours using recency, decaying visit frequency and opener relationships. It adjusts how many neighbours it considers and gives the centre more tolerance when it detects an active cluster. |
| **Recent to Left** | Moves the active tab to the left edge of its eligible segment. |
| **Recent to Right** | Moves the active tab to the right edge of its eligible segment. |

### Timing and working area

- **Focus duration:** 0–10 seconds in 0.5-second steps (default: 2 seconds). Use the slider, type a value, or choose **Instant**, **1s**, **2s**, **3s**, **5s**, or **10s**.
- **Centre tolerance:** 0–5 tab positions around the middle (default: ±1). Stable and Adaptive respect the selected range; Smart Focus can widen it. Strict Recency does not use it.
- **Recent cluster size:** Choose 5, 7, 9, 15, or all eligible tabs for the non-Stable centre modes (default: 9). In Adaptive and Smart Focus this sets a limit for the recent neighbours considered, rather than a number of tabs to move.
- **Rapid switching:** A newer activation cancels the previous pending move. Switching away from the browser also cancels a pending move.

### New tabs

- **Smart foreground placement:** On by default. Applies when a new tab opens in the foreground. Background tabs are not moved on creation; they can still be arranged when you select them later.
- **Centre:** Insert the new tab toward the middle of its eligible segment.
- **Beside opener:** Place the tab next to its opener when both are in the same eligible segment; otherwise fall back to the current arrangement direction.
- **Follow arrangement:** Use the current centre, left, or right direction for the new tab.
- **Chrome default:** Leave foreground creation in the location chosen by the browser.
- **Smart Focus (alpha) new-tab option:** Visible in Options, but this build still falls back to the current arrangement direction for new tabs. Smart Focus scoring applies to ordinary tab activation.
- **Bypass focus delay:** On by default for new foreground tabs. Turn it off to use the normal focus duration.
- **New centred tab:** Create directly at a safe insertion point via the popup or `Alt+Shift+T`. If the active tab is pinned or grouped, or TabOrbit is paused, the new tab opens at the end instead.

### Safeguards and undo

- **Pinned tabs:** Never moved by TabOrbit.
- **Tab-group boundaries:** Moves stay within the active tab’s group or contiguous ungrouped segment. Turn on **Skip grouped tabs** to leave grouped tabs untouched.
- **Window isolation:** Arranges the focused window only. Background-window activations do not reorder it.
- **Manual-move protection:** On by default. A manually moved tab is protected for 30 seconds; Strict Recency also avoids rearranging a segment with a protected tab.
- **Movement cooldown:** Off, 3, 5, or 10 seconds (default: 3). Limits repeated automatic movement of the same tab during ordinary activation.
- **Startup grace period:** Best-effort 10-second pause in automatic movement on browser startup.
- **Safe movement:** The extension checks that the active tab, window and tab segment are still eligible before moving. It can briefly retry if the browser is busy with a tab drag.
- **Undo last move:** Restores the last eligible individual move in the current window via the popup or `Alt+Shift+U`. It does not undo a whole Strict Recency rearrangement. It skips moves that are no longer safe, and does not survive an extension-worker restart in this version.

### Controls, preferences and privacy

- **Toolbar popup:** Pause/resume, switch arrangement mode, change focus duration and tolerance, toggle smart new tabs, open a centred tab, undo a move, or open full Settings.
- **Pause/resume:** Also available in Settings and via `Alt+Shift+R`. The toolbar badge shows **OFF** while paused. Shortcut bindings can be changed at `chrome://extensions/shortcuts`.
- **Full Settings:** Includes precise duration, presets, cluster size, grouped-tab handling, new-tab placement, delay bypass, manual protection, cooldown, and **Reset defaults**. The sliders preview changes as you drag; preferences are saved when you commit a change.
- **Browser-managed settings:** Popup and Options share preferences through the browser’s extension settings storage.
- **Minimal data and permissions:** The Manifest V3 extension requests only `storage`. It reacts to browser events rather than polling continuously. Placement uses tab IDs and relationships, not page titles or URLs. It has no analytics, telemetry, or persistent browsing activity log.
- **Short-lived focus state:** Adaptive and Strict use browser-session recency. In the alpha baseline, Smart Focus keeps up to 128 scored tabs per window in worker memory; a worker restart clears those scores. Restart recovery is separately tracked in the draft PR below.

### Browser limitations

TabOrbit can choose an insertion index but cannot control the native tab strip’s scrolling or guarantee exact on-screen centring. Browser-restored tabs are not always distinguishable from new ones, so startup protection is best effort. Smart closing, independent tab sleeping, and full related-tab clustering are not implemented in this alpha.

## Development and verification

- [Installation and configuration](docs/README.md)
- [v0.9.0 Alpha notes](docs/ALPHA-0.9.0.md) and [historical release notes](docs/RELEASE-NOTES.md)
- [Draft PR #1](https://github.com/StanTCL/taborbit/pull/1) adds Smart Focus recovery after an extension worker restart. Its [CI run](https://github.com/StanTCL/taborbit/actions/runs/47302067212) passed the Node suites and real Chromium tests for worker restart, pinned tabs, group boundaries, and unfocused windows. These changes are not yet merged into the alpha baseline.

## Distribution

The planned release candidate is **v0.9.9**, followed by **v1.0.0** as the first stable public release. Chromium CI is not a substitute for testing unpacked installation and tab behaviour in Google Chrome and Microsoft Edge. Before tagging an RC, validate the exact candidate in both browsers, verify an install/upgrade path from prior development packages, and produce a tested extension ZIP with release notes and installation instructions. Public store submission is a separate step.
