import { Plugin, usePlugin } from "@opencode/plugin/tui"
import type { LocationRef, ShellInfo } from "@opencode/client"
import { For, Show, createMemo, createSignal, onCleanup } from "solid-js"

/** One row per running shell the current session started, plus a dialog with stop/restart. */

const tick = 1000

function elapsed(started: number, now: number) {
  const s = Math.max(0, Math.round((now - started) / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`
  return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`
}

function label(shell: ShellInfo) {
  const command = shell.command.replace(/\s+/g, " ").trim()
  return command.length > 34 ? `${command.slice(0, 33)}…` : command
}

function tail(output: string, lines = 12) {
  const text = output
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/\r/g, "")
    .replace(/\n+$/, "")
  return text.split("\n").slice(-lines).join("\n")
}

function Services(props: { sessionID: string }) {
  const context = usePlugin()
  const [now, setNow] = createSignal(Date.now())
  const timer = setInterval(() => setNow(Date.now()), tick)
  onCleanup(() => clearInterval(timer))

  const running = createMemo(() => {
    const location = context.location ?? context.data.location.default()
    return context.data.shell
      .list(location)
      .filter((shell) => shell.status === "running")
      .filter((shell) => !shell.metadata.sessionID || shell.metadata.sessionID === props.sessionID)
      .sort((a, b) => a.time.started - b.time.started)
  })

  const open = (id: string) => {
    // Defer past the whole click sequence, otherwise the dialog reads it as an outside click and closes.
    setTimeout(() => {
      context.ui.dialog.show(() => <Details initialID={id} />)
      context.ui.dialog.set({ size: "large", centered: true })
    }, 120)
  }

  return (
    <Show when={running().length > 0}>
      <box flexDirection="column">
        <text fg={context.theme.text.muted}>SERVICES</text>
        <For each={running()}>
          {(shell) => (
            <box onMouseDown={() => open(shell.id)}>
              <text fg={context.theme.text.base}>{`● ${label(shell)} ${elapsed(shell.time.started, now())}`}</text>
            </box>
          )}
        </For>
      </box>
    </Show>
  )
}

function Details(props: { initialID: string }) {
  const context = usePlugin()
  const location: LocationRef = context.location ?? context.data.location.default()
  const [id, setID] = createSignal(props.initialID)
  const [output, setOutput] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const shell = createMemo(() => context.data.shell.get(id()))

  const load = async () => {
    try {
      const response = await context.client.shell.output({ id: id(), location, limit: 8192 })
      setOutput(tail(response.data.output))
    } catch {
      setOutput(undefined)
    }
  }
  void load()

  const refresh = async () => {
    context.data.shell.invalidate(location)
    await context.data.shell.sync(location)
  }

  const stop = async () => {
    if (busy()) return
    setBusy(true)
    try {
      await context.client.shell.remove({ id: id(), location })
      await refresh()
      context.ui.dialog.clear()
    } catch (cause) {
      setError(String(cause))
    } finally {
      setBusy(false)
    }
  }

  const restart = async () => {
    const current = shell()
    if (!current || busy()) return
    setBusy(true)
    setError(undefined)
    try {
      await context.client.shell.remove({ id: current.id, location })
      const created = await context.client.shell.create({
        command: current.command,
        cwd: current.cwd,
        metadata: current.metadata,
        location,
      })
      await refresh()
      setID(created.data.id)
      setOutput(undefined)
      void load()
    } catch (cause) {
      setError(String(cause))
    } finally {
      setBusy(false)
    }
  }

  const close = () => context.ui.dialog.clear()

  context.keymap.layer(() => ({
    mode: "global",
    commands: [
      { id: "shell-sidebar.stop", title: "Stop shell service", bind: "ctrl+k", run: stop },
      { id: "shell-sidebar.restart", title: "Restart shell service", bind: "ctrl+r", run: restart },
      { id: "shell-sidebar.close", title: "Close shell details", bind: "escape", run: close },
    ],
  }))

  const button = (title: string, hint: string, variant: "destructive" | "primary", run: () => void) => (
    <box
      border
      borderColor={context.theme.border.base}
      paddingLeft={1}
      paddingRight={1}
      onMouseDown={() => run()}
    >
      <text fg={context.theme.text.action[variant].base}>{title}</text>
      <text fg={context.theme.text.faint}>{hint}</text>
    </box>
  )

  return (
    <box flexDirection="column" gap={1} paddingLeft={2} paddingRight={2}>
      <box flexDirection="row" justifyContent="flex-end">
        <box border borderColor={context.theme.border.base} paddingLeft={1} paddingRight={1} onMouseDown={close}>
          <text fg={context.theme.text.muted}>esc</text>
        </box>
      </box>

      <Show when={shell()} fallback={<text fg={context.theme.text.muted}>Service has exited.</text>}>
        {(current) => (
          <box flexDirection="column">
            <text fg={context.theme.text.base}>{current().command}</text>
            <text fg={context.theme.text.muted}>
              {current().status} · {current().shell}
              {current().pid ? ` · pid ${current().pid}` : ""}
            </text>
            <text fg={context.theme.text.faint}>{context.ui.format.path(current().cwd)}</text>
          </box>
        )}
      </Show>

      <Show when={output()}>
        {(text) => (
          <box flexDirection="column" border borderColor={context.theme.border.base} padding={1}>
            <text fg={context.theme.text.muted}>OUTPUT</text>
            <text fg={context.theme.text.faint}>{text()}</text>
          </box>
        )}
      </Show>

      <Show when={error()}>{(message) => <text fg={context.theme.text.feedback.error.base}>{message()}</text>}</Show>

      <box flexDirection="row" gap={1}>
        {button("Stop", "ctrl+k", "destructive", stop)}
        {button("Restart", "ctrl+r", "primary", restart)}
      </box>
    </box>
  )
}

export default Plugin.define({
  id: "shell-sidebar",
  async setup(context) {
    const location = context.location ?? context.data.location.default()

    await context.data.shell.sync(location).catch(() => {})

    const refresh = () => {
      context.data.shell.invalidate(location)
      void context.data.shell.sync(location).catch(() => {})
    }
    const stops = [
      context.data.on("session.shell.started", refresh),
      context.data.on("session.shell.ended", refresh),
    ]

    const removeSlot = context.ui.slot({
      append: "sidebar.content",
      render: ({ sessionID }) => <Services sessionID={sessionID} />,
    })

    return () => {
      stops.forEach((stop) => stop())
      removeSlot()
    }
  },
})
