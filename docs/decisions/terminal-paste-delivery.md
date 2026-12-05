# Terminal paste route

> **Update, 2026-12-01:** the Clipboard fallback setting was removed. The paste
> routes below (and the generic completion-token paste that superseded the
> recording-start binding) no longer depend on a setting, and when no route
> can run, ordinary safe refusals now Copy. A marked password field never
> permits automatic Copy. See [current delivery policy](../dictation.md).

WezTerm, Alacritty, kitty, Ghostty and iTerm2 expose no AX text field that accepts writes, and posting Unicode key events to them is not reliable. They take a separate route: put the transcript on the clipboard, post one ⌘V, then put the user's clipboard back. Terminal.app (since 2026-12-01) takes the same route; a validated Terminal text area can still use [guarded Unicode dispatch](apple-terminal-delivery.md) without a shared-paste token, or if its clipboard snapshot fails or changes before publication. Other shared-paste refusals do not trigger Unicode typing. Automatic delivery to recognized standalone terminal apps flattens `\r\n`, `\n`, `\r` and `\t` to one space before the text guard (BUS-269); other controls and the 4096 cap still refuse, and History keeps the original text. Warp was hint-only under the old app binding. It now qualifies for generic shared paste and the same terminal text checks. Editor and browser terminal panes are not identified by that check (see [current routing and limits](../dictation.md#password-fields-and-terminals)).

**Apple Messages** (`com.apple.MobileSMS`) takes the same route (BUS-34). Its composer gives no readable AXValue, so AX insertion was skipped and dictation fell back to Copy. It is matched by its exact system path (`/System/Applications/Messages.app/Contents/MacOS/Messages`, `decide/messages_app.rs`), not by bundle name. Binding, ⌘V, clipboard restore, silent success and History status (Pasted, or Unverified when the clipboard was not restored) are identical. The `knownTerminal`, `pasteTerminal` and `pasteApp` snapshot fields keep their names (IPC contract) and now also cover Messages. Not verified on a Mac yet: real paste into Messages (empty composer, composer with text). Like the terminals, a paste lands wherever Messages has keyboard focus, which Voxloom cannot see.

## Route

The recording-start binding below is historical; shared paste now uses the completion-time destination.

- Native flags every snapshot `pasteTerminal`, with the terminal's app path (`pasteApp`) and pid (`appPid`, taken from the frontmost app when AX gave none), from the process's executable bundle name (`decide/known_terminal.rs`).
- **Binding.** When a dictation session starts (hold press, before any await), `delivery_paste_binding` records the pid and app path of the frontmost app if it is a paste terminal, and nothing otherwise. That value travels with the session and is read at delivery. It is never re-derived after transcription, so the terminal that was in front when you started dictating is the only one a paste can go to. Starting from the Voxloom window itself therefore never pastes.
- TS plans `paste` only when Clipboard fallback is on and that binding, the completion-time snapshot and the current snapshot all name the same terminal (same pid and app path), and the target is not secure, changed or closed. Otherwise nothing changes from before the route existed: Copy with the hint, or Failed when fallback is off. Notes at hold start then a terminal at delivery, or one terminal then another during transcription, both copy.
- `delivery_paste_text` receives the binding and re-resolves the frontmost app: same pid and app path as the terminal dictation started in, still on the allowlist (`decide/paste_target.rs`), Accessibility and event-posting permission granted, Secure Keyboard Entry off. A missing binding fails closed. Any failure is an `Err` and nothing was pasted; TS then copies with the terminal hint.
- **Silent success.** A clean paste has an empty message: no status line, no toast, no HUD result. History records it Pasted and native logs one line (never the text); a paste whose clipboard was not restored is recorded Unverified. Only a paste whose clipboard was not restored says so, in the warn tone: `Paste sent (clipboard not restored: <reason>)`. For screen readers a clean paste behaves like any result: the "Last transcript" live region updates; there is no status-line announcement.
- For a terminal, `\r\n`, `\n`, `\r` and `\t` are first flattened to one space each (BUS-269; History keeps the original). The text must then pass the same checks as Terminal dispatch (no other control characters, at most 4096 UTF-16 units). These checks do not establish that a shell or terminal interface will treat printable text as inert.
- ⌘V is posted as one flagged key press, using the keycode that types "v" in the current ASCII-capable layout (fallback: the ANSI V key). The layout lookup hops to the main thread.
- The sequence and the restore rules are in `decide/paste.rs`, tested with a fake host; `macos/pasteboard.rs` and `macos/paste.rs` are the OS glue.

## Clipboard restore

Before writing, every pasteboard item and type is copied out. The transcript is written as a single pasteboard item carrying both the string and the `org.nspasteboard.TransientType` marker, in one call, so clipboard managers that honor the convention never see it unmarked. If the marker cannot be attached, the write fails before the pasteboard is touched: nothing is pasted, the prior clipboard is put back, and the transcript is copied with the terminal hint, as before the paste route. After `CLIPBOARD_RESTORE_DELAY_MS` the saved items go back, but only if the pasteboard change count is still the one our write produced: a copy the user made meanwhile is never overwritten. If the old clipboard cannot be saved in full, no paste is sent. A restore failure after dispatch is reported as Unverified.

## Outcomes

A posted paste with the clipboard restored is recorded `pasted`, not verified insertion. The HUD is silent. An unrestored clipboard leaves the result `unverified`. Fallbacks to Copy show "Copied. Press ⌘V to paste.".

## Known gaps

- A password prompt that does not turn on Secure Keyboard Entry (for example `sudo` in most terminals) cannot be detected, so a dictation could be pasted into it.
- A terminal that reads the pasteboard later than the restore delay would paste the user's previous clipboard instead.
