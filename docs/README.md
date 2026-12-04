# TabOrbit 2.1.0

Install: extract the ZIP, open chrome://extensions, enable Developer mode, and Load unpacked the TabOrbit folder. For an upgrade replace the existing files and Reload. Disable other tab-reordering extensions.

## Modes
Stable Centre moves only the focused tab if outside the tolerance zone. Adaptive Centre also moves only the focused tab, choosing between the two middle positions (when available) to keep known recent neighbours close. Strict mode explicitly arranges a recent cluster; it may move multiple tabs. Left and Right modes are retained. Existing preferences are preserved; Stable remains the default.

## New tabs
Smart foreground placement is enabled by default. New foreground tabs bypass the focus delay by default and move once at most, subject to tolerance and group boundaries. Choose Centre, Beside opener (when known), Follow arrangement or Chrome default. Background creation is ignored. Turning off the bypass uses the normal focus delay. Alt+Shift+T creates a new tab at a safe insertion index directly; Alt+Shift+R toggles pause. Configure shortcuts at chrome://extensions/shortcuts. The direct shortcut falls back to the end when the current tab is pinned or grouped.

Chrome does not reliably identify restored tabs without additional access; foreground restores can be treated as new visits. Chrome controls native scrolling and physical viewport positioning. Native new-tab events occur after creation and may briefly shift the strip. No page titles/URLs are read. Only storage permission; session recency is used in Adaptive and Strict modes, not persistent activity logs. Sliders save committed changes only.

## Tests
Run from TabOrbit: node tests/order.test.js; node tests/settings.test.js; node tests/background.test.js. Browser test requires Python Playwright and Chromium with a working graphical display.

### Toolbar controls (2.2)
Click the icon to open quick settings (no longer directly toggles pause). Alt+Shift+R still toggles pause; Alt+Shift+T creates a centred tab; Alt+Shift+U requests undo of the last individual movement. Manual moves are temporarily protected by default. Full settings include cooldown and manual protection. Existing preferences remain unchanged. The startup grace period is best-effort, not reliable session-restore detection.
