# Changelog

## Unreleased

- `aspectRatio` on `<LemonSliceCall>`: `"9x16"` for a taller video that fills more of a phone screen. Defaults to `"2x3"`.
  Also in the debug menu, as "Video shape". Sent as `agent_overrides.aspect_ratio`.
- `agentOverrides.voicePipeline`: cascaded (`stt`, `llm`, `tts` models) or realtime (Fish Live 3, or
  Fish Realtime 1 Mini, which is refused on Roleplay).
  Cascaded models: AssemblyAI STT 3.7 Realtime Agent or Deepgram Flux Multilingual; Gemma 4 31B (Inference), or Qwen 3.6 Flash
  or Qwen 3.8 Flash (through OpenRouter, on the agent's OPENROUTER_API_KEY); Fish Drama 3 or Fish
  S2.1 Pro.
  Sent as `agent_overrides.voice_pipeline`.
- Voice settings next to the voice's model in `agentOverrides.voicePipeline`, such as `speed` and `volume`.
  See "Voice settings" in the README.
- The default pipeline is now STT 3.7 Realtime Agent, Gemma 4 31B and Fish Drama 3 (was
  Universal 3.6 Pro and Fish S2.1 Pro). Drama 3 falls back to S2.1 Pro.
- The agent's language follows the visitor's, including a mid-call switch.
- `agentOverrides.subtitlesTranslateTo`: the agent's transcript lines and action captions come
  translated, a sentence at a time. Sent as `agent_overrides.subtitles_translate_to`.
- `agentOverrides.replyLanguage`: a language tag the agent always replies in, whatever the visitor speaks,
  or `"auto"` (default) to reply in the visitor's language. Separate from `subtitlesTranslateTo`. Sent as
  `agent_overrides.reply_language`. Live 3 has no `"auto"`: without a supported language the call is
  refused with a 400.
- `agentOverrides.metaprompt`, `fillers` and `greetingPrompt`: turn off our meta prompt or the agent's
  "um"s, and set how it opens the call.
- The agent sends errors to the room on the data topic `agent/events`. See "Errors from the agent" in the README.
- The example now uses the cascaded pipeline, so Roleplay works; with Realtime 1 Mini it was refused.
- Removed `agentOverrides.ttsModel`: `agentOverrides.voicePipeline.tts` picks the voice engine. The visitor's
  voice pick is always used again.
- `"voice"` in `models`: voice only (model `none`). The image shows in a circle. No webhooks yet for these calls.
- Debug: `voicePipelinePicker` on `<LemonSliceCall>` shows a Debug pill in the corner of the call
  setup with the pipeline and subtitle language. `createRoomHandler` uses the pick only with
  `allowVoicePipelinePick: true`. `voicePipelinePickerStart` sets what the menu starts on, e.g. the
  room's own pipeline and languages. The menu also picks the reply language.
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
