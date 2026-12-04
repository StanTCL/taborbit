# TabOrbit

TabOrbit is a Chromium extension that keeps recently used tabs near the centre, left, or right of the tab strip. It reacts to tab events rather than continuously polling the browser.

**Current version: v0.9.0 Alpha.** For development and local testing, not a public store release.

## Features

| Feature | What it does |
| --- | --- |
| 1. Stable Centre | Moves only the active tab toward the middle when it is outside your tolerance range. This is the default. |
| 2. Adaptive Centre | Chooses between available middle positions to keep recently used tabs closer. |
| 3. Strict Recency | Reorders a recent cluster and may move more than one tab. |
| 4. Smart Focus (alpha) | Uses recency, visit frequency, and opener relationships to choose a position for the active tab. |
| 5. Left and Right modes | Move the active tab toward the chosen side of its eligible tab segment. |
| 6. Smart new-tab placement | Choose Centre, Beside opener, Follow arrangement, or Chrome default for new foreground tabs. Background tabs are left alone. |
| 7. Keyboard shortcuts | Use `Alt+Shift+T` to create a centred tab, `Alt+Shift+R` to pause or resume, and `Alt+Shift+U` to undo the last eligible move. |
| 8. Quick controls | The toolbar popup offers pause, arrangement, focus-delay and centre-tolerance controls. |
| 9. Tab and window safeguards | Pinned tabs stay fixed, moves respect group boundaries, unfocused windows are not rearranged, and manual moves get temporary protection by default. |
| 10. Minimal permissions | The manifest requests only `storage`. TabOrbit does not read page titles or URLs for placement and has no analytics or telemetry. |

Chrome controls the visible tab strip and its scrolling. TabOrbit can choose an insertion position, but it cannot guarantee exact on-screen centring. Session-restore detection is best effort.

## Development and verification

- [Installation and configuration](docs/README.md)
- [v0.9.0 Alpha notes](docs/ALPHA-0.9.0.md) and [historical release notes](docs/RELEASE-NOTES.md)
- [Draft PR #1](https://github.com/StanTCL/taborbit/pull/1) adds Smart Focus recovery after an extension worker restart. Its [CI run](https://github.com/StanTCL/taborbit/actions/runs/47302067212) passed the Node suites and real Chromium tests for worker restart, pinned tabs, group boundaries, and unfocused windows. These changes are not yet merged into the alpha baseline.

## Distribution

The planned release candidate is **v0.9.9**, followed by **v1.0.0** as the first stable public release. Chromium CI is not a substitute for testing unpacked installation and tab behaviour in Google Chrome and Microsoft Edge. Before tagging an RC, validate the exact candidate in both browsers, verify an install/upgrade path from prior development packages, and produce a tested extension ZIP with release notes and installation instructions. Public store submission is a separate step.
