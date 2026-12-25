# Markdown Hover TOC

Navigate headings in VS Code's built-in markdown preview. It works in both "Open Preview" and "Reopen Editor With > Markdown Preview".

![The panel pinned next to the text](images/panel.png)

## Usage

**Panel.** Faint marks at the left edge of the preview show that there are headings. Move the mouse there and a panel slides in with the headings, indented by level, and the section you are reading highlighted. Click a heading to scroll to it. The panel hides when the mouse leaves, unless you pin it with the button at the top.

**Jump list.** With the focus in the preview, press `Cmd+Shift+O` (`Ctrl+Shift+O` on Windows and Linux). The page follows the selection.

![The jump list](images/jump-list.png)

| Key | Action |
|---|---|
| Type | Search the headings. Every word has to match, and abbreviations work: `gst` finds "Getting started". |
| `Up` / `Down` | Move |
| `Enter` | Stay at the heading |
| `Esc` | Return to where you were |

**Back and forward.** `Alt+Left` (`Option+Left` on macOS) returns to where you were before the last jump, and `Alt+Right` goes forward again. The arrows at the top of the panel do the same. Press repeatedly to go further. When there is nowhere left to go, VS Code handles the key as usual.

To search the text and not only the headings, use VS Code's own `Cmd+F` / `Ctrl+F`.

In text editors `Cmd+Shift+O` still opens VS Code's own symbol list. If that list also opens when you are looking at a preview, the preview does not have the focus: click into it first.

## Settings

| Setting | Default | |
|---|---|---|
| `markdownHoverToc.jumpListShortcut` | `mod+shift+o` | Opens the jump list |
| `markdownHoverToc.jumpBackShortcut` | `alt+left` | Returns from a jump |
| `markdownHoverToc.jumpForwardShortcut` | `alt+right` | Goes forward again |
| `markdownHoverToc.panel.side` | `left` | `left` or `right` |
| `markdownHoverToc.panel.width` | `320` | Pixels, 160 to 800 |
| `markdownHoverToc.panel.maxLevel` | `6` | Deepest heading level in the panel. The jump list always has all of them. |
| `markdownHoverToc.panel.pinned` | `false` | Keep the panel open |
| `markdownHoverToc.panel.markers` | `true` | Show the marks at the edge |

Open previews reload when a setting changes.

### Change a shortcut

```json
"markdownHoverToc.jumpListShortcut": "ctrl+alt+j"
```

- Join keys with `+`. The modifiers are `mod` (Cmd on macOS, Ctrl elsewhere), `cmd`, `ctrl`, `alt` and `shift`.
- The last part is a letter, a digit, a punctuation key, `left`, `right`, `up`, `down`, `backspace` or `f1` to `f12`. Anything except a function key needs `mod`, `cmd`, `ctrl` or `alt`.
- An empty value turns the shortcut off and leaves the key to VS Code.
- An invalid value falls back to the default.

The shortcuts are not in the Keyboard Shortcuts editor. The preview handles the keys itself, because VS Code gives extensions no way to scroll the built-in preview from a command without reloading it or opening a second tab.

## Limitations

- A skipped level (for example `#` followed by `####`) is indented by one step.
- The pin button is remembered separately for "Open Preview" and "Reopen Editor With". The `panel.pinned` setting applies to both.
- A pinned panel only opens on hover while the preview is too narrow to show it next to the text.
- Previews from other markdown extensions are not supported, only the built-in one.

## Development

Needs Node.js 22.18 or later.

```sh
npm install
npm test                  # type check, unit tests and integration tests
npm run package           # creates markdown-hover-toc-<version>.vsix
```

The integration tests download VS Code into `.vscode-test/` and open several windows with a temporary profile. Your own VS Code is not touched. Set `MHT_VSCODE_VERSION=1.100.0` to test another version, or `MHT_VSIX=<file>` to test a packaged extension.

`sample.md` covers the unusual headings: duplicates, inline code, links, skipped levels, `#` lines in code blocks and more.
