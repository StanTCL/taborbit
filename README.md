# TabOrbit

TabOrbit is a Chromium extension that keeps recently used tabs near the centre, left, or right of the tab strip. It reacts to tab events rather than continuously polling the browser.

## Getting started

| Build | What’s available |
| --- | --- |
| **v0.9.0 Alpha on `main`** | This is the source you get from the default branch. See the [full alpha feature list](#features). |
| **v1.0.0 RC, private** | [Download the private ZIP and checksum](https://github.com/StanTCL/taborbit/actions/runs/47337312617/artifacts/15841923450), or see the [full candidate feature guide](https://github.com/StanTCL/taborbit/blob/cf855a39675699b49f136b58b1161b16395bbb84/README.md). GitHub repository access is required. The candidate has not been merged or published. |
| **v1.3.0 Stage RC, private** | [Download the private ZIP and checksum](https://github.com/StanTCL/taborbit/actions/runs/47363732497/artifacts/15854348737) or see the [Stage quick-start guide](https://github.com/StanTCL/taborbit/blob/110eb8701a91103124f7930b0f5ae85253b8c56c/docs/README.md). Adds session-only presentation queues and Back to Demo. |

For the private RC, extract the ZIP, open your browser’s Extensions page, enable **Developer mode**, and use **Load unpacked** on the folder containing `manifest.json`. If upgrading an existing unpacked installation, keep a copy of the previous files, replace them in the **same folder**, and reload the existing extension entry instead of removing it. See the [RC install and rollback guide](https://github.com/StanTCL/taborbit/blob/cf855a39675699b49f136b58b1161b16395bbb84/docs/README.md).

## Interactive previews

[Open the private TabOrbit Feature Lab](https://taborbit-feature-lab.flowyreed256.chatgpt.site). These are click-through simulations of the private RCs, not live browser recordings. They do not read or change your real tabs. GitHub links open the simulations outside the README; access is restricted to the preview owner’s ChatGPT account.

| Feature | What to try |
| --- | --- |
| [Stage](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#stage) | Queue sample tabs, step through a demo, go off-script, then select Back to Demo. |
| [Tab arrangement and timing](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#arrange) | Try Stable Centre, Adaptive Centre, Strict Recency, Smart Focus, Front and Back, plus centre tolerance. |
| [New-tab placement](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#newtabs) | Compare where ordinary new tabs and tabs with an opener land. |
| [Per-window rules and pause](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#windows) | Give windows different rules, opt one out, and simulate a 15-minute pause expiring. |
| [One-shot moves and Undo](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#undo) | Move one tab once or reverse a sample whole Strict Recency rearrangement. |
| [After-close focus](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#afterclose) | Compare Browser default, Last used in this window, and Opener when known. |
| [Safeguards and placement explanations](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#safeguards) | See why pinned, grouped, recently moved or inactive-window tabs stay put, and how delay and cooldown affect a move. |
| [Settings backup and restore](https://taborbit-feature-lab.flowyreed256.chatgpt.site/#backup) | Preview the preferences-only JSON, change a setting, and restore it. |

## Features

This is the full feature list for **v0.9.0 Alpha on `main`**. The private release candidate’s additions are listed separately below.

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
- **Short-lived focus state:** Adaptive and Strict use browser-session recency. In the alpha baseline, Smart Focus keeps up to 128 scored tabs per window in worker memory; a worker restart clears those scores. The private release candidate adds worker-restart recovery.

### Browser limitations

TabOrbit can choose an insertion index but cannot control the native tab strip’s scrolling or guarantee exact on-screen centring. Browser-restored tabs are not always distinguishable from new ones, so startup protection is best effort. Smart closing, independent tab sleeping, and full related-tab clustering are not implemented in this alpha.

## What the private 1.0.0 RC adds

- **Move to Front / Move to Back:** Clearer labels for the existing arrangement modes. Their saved Left/Right preferences still work. **Front** and **Back** are also available separately for new foreground tabs.
- **Move this tab once:** Use the toolbar to move only the active tab to Front, Centre, or Back. This doesn’t change the saved arrangement and supports Undo. Pinned tabs and group boundaries remain protected.
- **Placement for tabs with an opener:** Optionally give these tabs a different position, such as **Beside opener**, while other new tabs use the standard position. The override applies only when the browser supplies an opener; it inherits the standard position by default.
- **Smart Focus for new tabs:** The candidate uses opener and recent tab activity even when the regular arrangement is different. Its bounded Smart Focus state also survives an extension-worker restart within the same browser session.
- **After closing a tab:** Opt into returning to the last-used tab in the same window or the tab that opened the closed one. Browser default is unchanged unless you opt in, and TabOrbit never closes tabs for you.
- **Settings backup and restore:** Export preferences to a local JSON file, choose a backup, and select **Restore settings** after validation. The file contains preferences only, not open tabs, titles, URLs or browsing history.
- **Private distribution:** The ZIP includes install and rollback instructions, an offline feature guide, a per-file checksum inventory and an archive SHA-256.

See the [v1.0.0 RC release notes](https://github.com/StanTCL/taborbit/blob/cf855a39675699b49f136b58b1161b16395bbb84/docs/RELEASE-NOTES.md) for the full version history.

## Verification and distribution

- [Current private v1.0.0 RC checks](https://github.com/StanTCL/taborbit/actions/runs/47337312617) passed the Node regression suites, settings compatibility and permissions checks, and ZIP checksum verification on the exact candidate commit. They did not run Chrome or Edge install tests.
- [Historical v0.9.1 upgrade run](https://github.com/StanTCL/taborbit/actions/runs/47317176291) verified the extension ID and saved settings across a v0.9.0-to-v0.9.1 upgrade using Chromium. It is not browser validation of the 1.0 candidate.
- [v0.9.0 Alpha notes](docs/ALPHA-0.9.0.md) describe the default-branch baseline.

There is no public store release. Private release candidates are available as unpacked ZIPs only.
