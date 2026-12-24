# Changelog

## Unreleased

- Roleplay calls use the `companion-waist-up` crop: top of the head to the waist, wider than the
  `bust` crop used before. Each image is prepared once more, the first time it is used.
- `agentOverrides` forwards every field, not only the ones this package names, so a new backend
  override needs no release here. The name goes from camelCase to snake_case, a string, number or
  boolean goes as it is, and a list or object goes as JSON. The named fields are sent as before.
- `agentOverrides.type`: a session type, e.g. `"anime"`. The backend can keep its own prompts per
  type. Omit for the default.

## v0.7.0

- With `agentOverrides.ttsModel` set and no room `voiceId`, the setup's Suggested voice no longer
  names an image-matched Fish voice the call would not use.
- `agentOverrides.ttsModel`: the voice engine as "provider/model", e.g. `elevenlabs/eleven_v4_turbo`.
  Omit for Fish. The room's `voiceId` is then one of that provider's voice ids.

## v0.6.0

- Pills have an X that hides the pill for the rest of the call.
- A pill takes `sticky`: an action pill stays after a tap so it can be tapped again. Off by
  default.

## v0.5.0

- `voiceId` on `<LemonSliceCall>` sets the **Suggested** voice. It is shown without asking the
  start-call route and sent when the call starts, so it overrides the room's `voiceId`.
- The chat panel starts open on Roleplay and closed on FaceTime and FaceTime Lite. Set
  `transcriptOpen` on a `models` entry to change it.
- A pill takes `chatMessage`: sent as the visitor's line in place of the label, and shown in
  the transcript. Use it for a longer description than fits on the pill.
- A scene pill's `prompt` is renamed `roleplayPrompt`. `prompt` still works but is deprecated;
  `roleplayPrompt` wins when both are set.

## v0.4.0

- `voiceId` on the room is optional. Leave it out to have LemonSlice pick a voice that fits the
  avatar image; the same image always gets the same voice.
- **Suggested** shows the name of the voice the call will use when it is a listed voice. The
  call setup gets it with a GET to `startCallUrl`, so export the handler as both `GET` and
  `POST` (`export { handler as GET, handler as POST }`). Without `GET`, Suggested shows no name.
- The `suggestedVoiceId` prop is removed; delete it from `<LemonSliceCall>`.

## v0.3.0

Improve developer ergonomics. Add suggestion pills, including scene changes to a new
reference image.

## v0.2.0

Various UI updates. Enable roleplay actions.

## v0.1.0

Initial release.
