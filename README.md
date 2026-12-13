# opencode-shell-sidebar

A TUI plugin for OpenCode that lists the long-running shell commands (dev servers, watchers, tunnels) started in the
current session and lets you stop or restart them from the sidebar.

```
SERVICES
● pnpm run serve 2m14s
```

Click a row to open a dialog with the command, `cwd`, PID, shell, a tail of its output, and **Stop** / **Restart**
buttons (`ctrl+k` / `ctrl+r`).

## How it works

OpenCode runs every agent shell command through its shell registry, and the sidebar reads it from the local data layer:

| What | API |
| --- | --- |
| running commands for the location | `context.data.shell.list(location)` |
| live refresh | `session.shell.started` / `session.shell.ended` events |
| stop | `context.client.shell.remove({ id })` |
| restart | `shell.remove` then `shell.create({ command, cwd, metadata })` |
| output tail | `context.client.shell.output({ id, limit })` |

Rows are filtered to the current session via `shell.metadata.sessionID`; commands without a session (started from the
TUI itself) are shown too. The section is hidden when nothing is running.

## Install

```json title="~/.config/opencode/cli.json"
{
  "plugins": ["/absolute/path/to/opencode-shell-sidebar"]
}
```

OpenCode discovers `<global-config>/plugins/*/tui.tsx` and project `.opencode/plugins/*/` automatically, so you can also
drop the directory there instead of editing `cli.json`. The TUI reloads `cli.json` on save; no restart needed.

## Development

```sh
pnpm install
pnpm typecheck
```

The plugin is plain `.tsx` with no build step: OpenCode transpiles the `./tui` export at load time.

## Notes

- Only non-interactive shell commands are tracked. The TUI's own terminal (PTY) does not appear.
- Clicking needs a terminal that reports mouse events; the dialog buttons also work on `ctrl+k` / `ctrl+r`.
- Long output is truncated to the last 12 lines and ANSI escapes are stripped.
