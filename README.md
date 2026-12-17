# @lemonslice/hosted-call

A React component that puts a talking LemonSlice avatar on your site.

This repo exposes both the Roleplay and FaceTime experiences.

```
<LemonSliceCall>  ──▶  your /start-call route  ──▶  LemonSlice
```

**You need:** a LemonSlice API key and React 18+.

---

## 1. See it in action (spin up the example)

```bash
git clone git@github.com:lemonsliceai/hosted-call-{customer}.git lemonslice
cd lemonslice

pnpm i                      # build the package
cd example && pnpm i        # Build the example
cp .env.example .env.local  # paste your LEMONSLICE_API_KEY
pnpm dev
```

Open <http://localhost:3001> and play with your UI.

`example/` is a demo app. It stays in this repo but is never installed into your app.

To customize the call, edit `example/call-config.ts`. Everything the example's start-call route sends is set there:

- `AGENT_IMAGE_URL`, `VOICE_ID`, `CHARACTER_PROMPT`: the avatar's image, voice and character.
- `AGENT_OVERRIDES`: settings for the agent:
  - `voicePipeline`: how the agent listens and speaks, cascaded or realtime, with its models and settings such as speed and volume. See [Voice settings](#voice-settings).
  - `replyLanguage` and `subtitlesTranslateTo`: the language the agent replies in, and transcript translation.
  - `actionDetectorPrompt`, `directorPrompt` and `actionDescriptionSuffix`: the Roleplay prompts that trigger and describe actions; see `example/call-config-examples.ts` for examples.
- `SUGGESTIONS`: the action pills on the video.

To try other settings without editing the file, set `NEXT_PUBLIC_VOICE_PIPELINE_PICKER=1` in `example/.env.local`. A **Debug** menu then shows in the call setup, starting on the `call-config.ts` values.

## 2. Install it into your app

### 1. Fork this repository into your GitHub account

1. On GitHub, click **Fork**.
2. Choose your personal account or organization as the owner and keep it private.
3. Clone your fork locally alongside your application:

```bash
git clone git@github.com:<your-org>/<your-fork>.git hosted-lemonslice-call
cd hosted-lemonslice-call
pnpm install
pnpm build
```

4. In `package.json`, update the package `name` to your own scope, for example `@your-org/hosted-lemonslice-call`.

### 2. Use package locally

While developing, link the package directly into your app without publishing:

**In `hosted-lemonslice-call/`:**

```bash
pnpm build
pnpm link --global
```

*(You can also run `pnpm dev` in `hosted-lemonslice-call/` so `tsup --watch` rebuilds on save).*

**In your app:**

```bash
pnpm link --global @your-org/hosted-lemonslice-call
```

*(If you use `npm`, run `npm link` inside `hosted-lemonslice-call/` and `npm link @your-org/hosted-lemonslice-call` in your app).*

Your app now reads the local `hosted-lemonslice-call/dist` bundle directly.

### 3. Deploy npm package for production

When you are ready to release, publish from your `hosted-lemonslice-call/` directory:

```bash
npm login
pnpm build
```

> **Bump the version before every publish**:
>
> ```bash
> npm version patch   # bug fixes: 1.0.0 → 1.0.1
> npm version minor   # new features, backwards compatible: 1.0.0 → 1.1.0
> npm version major   # breaking changes: 1.0.0 → 2.0.0
> ```

Then publish your package:

- **Private package (recommended):** keeps your code restricted to your npm organization.

  ```bash
  npm publish --access restricted
  ```

  *(Requires an npm paid organization plan or private registry).*

- **Public package:** visible and installable by anyone who knows the package name.

  ```bash
  npm publish --access public
  ```

### 4. Run in production pointing to your npm package

In your app's `package.json`, install your published package:

```json
{
  "dependencies": {
    "@your-org/hosted-lemonslice-call": "^1.0.0"
  }
}
```

Run `pnpm install` (or `npm install`) and commit `package.json` plus your lockfile.

#### CI / Hosting environment variable for private packages: `NPM_TOKEN`

If you published as a **private** npm package, your build environment (Vercel, Docker, AWS, etc.) needs access to install it:

1. Generate a read-only granular access token on npm ([npmjs.com/settings/tokens](https://www.npmjs.com/settings/tokens)) scoped to read `@your-org/hosted-lemonslice-call`.
2. Add an environment variable / secret named `NPM_TOKEN` in your hosting platform or CI provider with that token as the value.
3. Most platforms (like Vercel and Netlify) automatically detect `NPM_TOKEN` and authenticate npm installs. For custom CI or Docker builds, create or check in an `.npmrc` file at the root of your application:

   ```ini
   //registry.npmjs.org/:_authToken=${NPM_TOKEN}
   ```

*(If your package is public, you do not need `NPM_TOKEN` — platforms install it without authentication).*

### 5. (As necessary) Pull updates from LemonSlice

LemonSlice ships updates to `lemonsliceai/hosted-call-{customer}`. Pull them into your fork to pick them up.

```bash
git remote add upstream git@github.com:lemonsliceai/hosted-call-{customer}.git   # once
git fetch upstream
git checkout main
git merge upstream/main
pnpm install
pnpm build
git push origin main
```

## 3. Set your key — server side only

```bash
LEMONSLICE_API_KEY=sk_lemon_...
LEMONSLICE_API_URL=https://lemonslice.com/api/liveai/rooms

# Optional. Points the room at a specific LiveKit agent.
# Only needed for custom agent deploys.
# LEMONSLICE_LIVEKIT_AGENT_NAME=lemonslice-hosted-agent
```

## 4. Add the start-call endpoint on your backend server

Copy this from `example/app/api/lemonslice/start-call/route.ts`, which reads its values from `example/call-config.ts`:

```ts
// app/api/lemonslice/start-call/route.ts
import { createRoomHandler } from "@your-org/hosted-lemonslice-call/server";
import { auth } from "@/lib/auth";

const handler = createRoomHandler({
  apiKey: process.env.LEMONSLICE_API_KEY!,
  lemonSliceUrl: process.env.LEMONSLICE_API_URL!,

  // Optional: receive usage and session-end events (see below).
  webhookUrl: "https://your-app.com/api/lemonslice/webhook",

  // Optional. Sent as livekit_agent_name_override. Leave unset for the default agent.
  livekitAgentNameOverride: process.env.LEMONSLICE_LIVEKIT_AGENT_NAME,

  room: {
    prompt: "You are June, a small-town baker who moved to the city after calling off your wedding.",
    voiceId: "0984f8581bbb4e5e980a990abb865874",
    agentImageUrl: "https://cdn.example.com/avatar.png",

    // Optional settings for the agent. Every field is forwarded to it.
    agentOverrides: {
      // Omit for the default (shown). Models must be from VOICE_PIPELINE_MODELS.
      voicePipeline: {
        type: "cascaded", // speech to text, then LLM, then text to speech
        stt: { model: "assemblyai/assemblyai-stt-3-7-realtime-agent" },
        // stt: { model: "deepgram/flux-general-multi" },
        llm: { model: "google/gemma-4-31b-it" },
        // llm: { model: "qwen/qwen3.6-flash" }, // through OpenRouter
        // llm: { model: "qwen/qwen3.8-flash" }, // through OpenRouter
        tts: { model: "fishaudio/drama-3" }, // also speed, volume and more: see "Voice settings"
        // tts: { model: "fishaudio/s3-pro" },
        // tts: { model: "fishaudio/s2.1-pro" },
      },
      // Or realtime speech to speech:
      // voicePipeline: { type: "realtime", model: "fishaudio/live-3" }, // needs a replyLanguage
      // voicePipeline: { type: "realtime", model: "fishaudio/realtime-1-mini" }, // not on Roleplay

      // "auto" (default): the agent replies in the visitor's language. A language tag such as
      // "ja": the agent always replies in it. Live 3 has no auto and needs one of:
      // "en", "zh", "ja", "es", "pt", "fr", "de", "ko". Without one the call is refused (400).
      replyLanguage: "auto",

      // Translate the agent's transcript lines into this language. Omit to leave them as is.
      // subtitlesTranslateTo: "ja",

      // Early access, Roleplay only (ask us for the guide). Empty keeps the backend's default prompt.
      // See example/call-config-examples.ts for example prompts.
      actionDetectorPrompt: "",
      directorPrompt: "",
      actionDescriptionSuffix: "",
    },
  },

  // Calls bill to your account — only let your own users start one.
  authorize: async (request) => {
    const session = await auth(request);
    if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  },
});

export { handler as GET, handler as POST };
```

To vary the avatar per visitor, pass a function instead:

```ts
room: async (request) => {
  const user = await auth(request);
  return { prompt: promptFor(user), voiceId: user.voiceId, agentImageUrl: user.imageUrl };
},
```

| `/room` param | description |
| --- | --- |
| `prompt` | Prompt for the LLM to be used as the avatar's knowledge base. Max 40,000 characters. |
| `voiceId` | Optional. Fish Audio voice ID. Leave it out to have LemonSlice pick a Fish voice that fits the image. |
| `agentImageUrl` | Public `https://` image of the avatar. |
| `webhookUrl` | Optional. Overrides the handler's `webhookUrl` for this visitor. |
| `agentOverrides` | Optional. Settings for the agent; every field is forwarded to it, its name turned from camelCase to snake_case, so a new agent setting needs no update here. The voice fields below work on every account; they are checked first, and a bad one is refused with a 400. Early access, Roleplay only (ask us for the guide): `actionDetectorPrompt`, `directorPrompt`, and `actionDescriptionSuffix`, each up to 40,000 characters; an empty string keeps the backend's default. |
| `agentOverrides.voicePipeline` | Optional. `{ type: "cascaded", stt: { model }, llm: { model }, tts: { model } }` or `{ type: "realtime", model }`, each model one of `VOICE_PIPELINE_MODELS` (exported from `/server`). Cascaded models are LiveKit Inference models (TTS `fishaudio/drama-3`, the default, or `fishaudio/s2.1-pro`), except LLMs `qwen/qwen3.6-flash` and `qwen/qwen3.8-flash`, which the agent calls through OpenRouter on its `OPENROUTER_API_KEY`. STT `assemblyai/assemblyai-stt-3-7-realtime-agent` or `deepgram/flux-general-multi`. Omit for the default: STT `assemblyai/assemblyai-stt-3-7-realtime-agent`, LLM `google/gemma-4-31b-it`, TTS `fishaudio/drama-3`. The agent's language follows the visitor's. Sent to the agent as `agent_overrides.voice_pipeline`, a JSON string. Realtime models: `fishaudio/live-3` (Fish listens and speaks, the agent's LLM writes the replies) and `fishaudio/realtime-1-mini` (one model listens, thinks and speaks; not on Roleplay, where the call is refused with a 400; Fish has evaluated it on English only, and an unknown `voiceId` gets Fish's default voice with no error). Speed, volume and more: see "Voice settings". |
| `agentOverrides.replyLanguage` | Optional. The language the agent always replies in, a BCP 47 tag such as `ja` or `zh-Hans`, whatever language the visitor speaks. `"auto"` or omitted: the agent replies in the visitor's language. Live 3 has no auto: with it, set one of `en`, `zh`, `ja`, `es`, `pt`, `fr`, `de` or `ko` (or a variant such as `zh-Hans`), or the call is refused with a 400. Separate from `subtitlesTranslateTo`. With `allowVoicePipelinePick`, the debug menu's pick wins. |
| `agentOverrides.subtitlesTranslateTo` | Optional. A language such as `"ja"`: the agent's lines in the transcript (and the caption on the video) are translated into that BCP 47 language (`ja`, `en`, `zh-Hans`, `zh-Hant`, `ko`, …). Each sentence shows as soon as it is translated, ahead of the agent's voice rather than in time with it. The visitor's lines stay as they said them. Sent as `agent_overrides.subtitles_translate_to`. Omit for none. |

Pass the avatar's voice to `<LemonSliceCall>` as `voiceId`, the same value as `voiceId` here.
**Suggested** is that voice, and it is sent when the call starts. Without the prop, the call
setup asks this route for the voice with a GET (and shows no name without the `GET` export): the
room's `voiceId` or, without one, a voice LemonSlice picks to fit the avatar image (the same
image always gets the same voice). Suggested shows the voice's name when it is a listed voice.
If the visitor picks a voice other than **Suggested**, `createRoomHandler` uses that Fish Audio
voice instead.

To pick the pipeline from a debug menu while testing, set `voicePipelinePicker` on
`<LemonSliceCall>` and `allowVoicePipelinePick: true` on `createRoomHandler`. The pick then
replaces the room's `agentOverrides.voicePipeline`, `replyLanguage` and `subtitlesTranslateTo`, so
start the menu on the room's values with
`voicePipelinePickerStart={{ voicePipeline, replyLanguage, subtitlesTranslateTo }}`; otherwise it starts
on the default pipeline with translation off, and sends that. Without `allowVoicePipelinePick`, a pipeline sent from the
browser is ignored, and one that is not a listed combination is refused with a 400.

### Voice settings

**1. Pick a pipeline.** There are two types, cascaded and realtime, and realtime has two models:

| `type` | `model` | Good for | Watch out for |
| --- | --- | --- | --- |
| `cascaded` (default): speech to text, LLM, text to speech | One each for `stt`, `llm` and `tts` | Control over speed, volume and the LLM. Works on every video model | Three models to choose |
| `realtime`: speech to speech | `fishaudio/live-3` | Realtime voice on every video model, Roleplay included | Needs a `replyLanguage`; it has no `"auto"` |
| `realtime`: speech to speech | `fishaudio/realtime-1-mini` | One model does it all | Not on Roleplay. Evaluated on English only |

**2. Add settings next to the voice's model.** All are optional; one you leave out keeps its default. Cascaded settings go inside `tts`, realtime ones beside `model`:

```ts
voicePipeline: {
  type: "cascaded",
  stt: { model: "assemblyai/assemblyai-stt-3-7-realtime-agent" },
  llm: { model: "google/gemma-4-31b-it" },
  tts: { model: "fishaudio/drama-3", speed: 1.1, volume: -3 },
},
// or
voicePipeline: { type: "realtime", model: "fishaudio/live-3", own_speech: "quiet" },
replyLanguage: "en", // Live 3 needs one
```

**3. Start a new call.** The agent checks the settings when the call starts. One the model does not have, or a bad value, ends the call with an `invalid_config` error that names it. `<LemonSliceCall>` does not show that error, so if a call ends right after a change, check the ranges below first (see [Errors from the agent](#errors-from-the-agent)).

| Cascaded: `tts` | Values | Default | What it does |
| --- | --- | --- | --- |
| `speed` | 0.5 to 2 | 1 | How fast the agent talks |
| `volume` | -20 to 20 | 0 | Louder or quieter, in decibels |
| `temperature` | 0 to 1 | 0.7 | Higher is more varied, lower is steadier |
| `latency` | `low`, `balanced`, `normal` | `balanced` | `normal` starts each reply about 0.3 seconds later |

| Realtime: `fishaudio/live-3` | Values | Default | What it does |
| --- | --- | --- | --- |
| `own_speech` | `natural`, `quiet` | `natural` | `quiet` turns off the agent's own "mm"s and breaths between replies |
| `backchannel_strength` | 1 to 10 | Fish's | How readily the agent makes listening sounds |
| `answer_asides` | true, false | false | Also answers speech Fish judges was not meant for the agent |
| `eager_turns` | true, false | true | Starts the reply as soon as the visitor pauses |
| `noise_cancellation` | true, false | true | Cleans the visitor's audio |
| `text_rules` | true, false | true | Adds Fish's rules for writing spoken text to the prompt |

| Realtime: `fishaudio/realtime-1-mini` | Values | Default | What it does |
| --- | --- | --- | --- |
| `eagerness` | `low`, `medium`, `high`, `auto` | `auto` | `low` waits longer before answering. The others do the same thing |
| `backchannel_strength` | 0 to 10 | 0 (off) | Listening sounds while the visitor talks |
| `thinking` | true, false | true | Thinks before it answers. Fish advises leaving it on |

The realtime models have no speed, volume or temperature.

More settings for cascaded `tts`:

| Cascaded: `tts` | Values | Default | What it does |
| --- | --- | --- | --- |
| `top_p` | 0.1 to 1 | 0.7 | Like `temperature` |
| `normalize_loudness` | true, false | true | Evens out loudness. S2.1 Pro only |
| `normalize` | true, false | true | Reads out numbers, dates and abbreviations |
| `chunk_length` | 100 to 300 | 100 | Characters Fish collects before it speaks |
| `min_chunk_length` | 0 to 100 | 50 | Fewest characters in a piece |
| `max_new_tokens` | 256 to 4096 | 1024 | Longest audio per piece. Too low cuts sentences short |
| `condition_on_previous_chunks` | true, false | true | Keeps the voice consistent between pieces |
| `early_stop_threshold` | 0 to 1 | 1 | When Fish stops generating a piece early |

### Webhook events

If `webhookUrl` is set (it must be `https://`), LemonSlice POSTs JSON to it for each call:

| Event | When |
| --- | --- |
| `session.usage` | Every 60 seconds |
| `session.ended` | Once, when the session ends |

Each event carries the `session_id` returned when the call started, so you can match it
to your user.

**What we POST**

```jsonc
// session.usage
{
  "event": "session.usage",
  "session_id": "0f4c1a9e-5b77-4d21-9d0e-8c3b1f2a6e55",
  "credits_used_total": 12.5,
  "total_billable_duration_sec": 76.4,
  "occurred_at": "2026-10-15T18:03:21.512165+00:00"
}

// session.ended
{
  "event": "session.ended",
  "session_id": "0f4c1a9e-5b77-4d21-9d0e-8c3b1f2a6e55",
  "credits_used_total": 41.75,
  "total_billable_duration_sec": 254.2,
  "full_transcript": [
    { "role": "user",   "text": "Hey, what can you do?",      "occurred_at": "2026-10-15T18:02:05.118431+00:00" },
    { "role": "avatar", "text": "I can walk you through it.", "occurred_at": "2026-10-15T18:02:07.904772+00:00" }
  ]
}
```

**What we expect back**

Any `2xx` acknowledges the event. For `session.usage`, return `{ "terminate": true }` to
end the call right away — useful for cutting a visitor off at your own credit limit.

| Event | Timeout | If you don't ack |
| --- | --- | --- |
| `session.usage` | 10s | Failed messages will be skipped |
| `session.ended` | 20s | Will arrive at least once |

### Errors from the agent

When something goes wrong on a call, the agent sends the reason to everyone in the LiveKit room, as
JSON on the data topic `agent/events`:

```json
{
  "type": "error",
  "code": "invalid_config",
  "message": "agent_overrides.reply_language is 'auto', which Live 3 does not support. Choose one of: en, zh, ja, es, pt, fr, de, ko"
}
```

| `code` | What happened | The call |
| --- | --- | --- |
| `invalid_config` | A setting is missing or not supported, such as Live 3 without a supported `reply_language`, or Realtime 1 Mini on Roleplay. Fix it and start a new call | Ends |
| `avatar_failed` | The avatar could not start, such as a wrong API key | Ends |
| `reply_failed` | The agent could not say a reply or the greeting, such as a `voice_id` that does not exist | Goes on |
| `call_failed` | Speech to text, the LLM or the voice failed, and so did any fallback | Ends |

When the call ends, the room closes about a second after the error. `message` is written for
developers: log it, and show visitors your own text. `<LemonSliceCall>` does not show or log
these errors.

**If you build your own client, listen for this topic.** Without it, these calls only go silent or
disconnect, with no reason given:

```ts
import { RoomEvent } from "livekit-client";

room.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
  if (topic !== "agent/events") return;
  const event = JSON.parse(new TextDecoder().decode(payload));
  if (event.type === "error") console.error("[lemonslice]", event.code, event.message);
});
```

The topic carries other messages too, so check `type`.

## 5. Import the styles

Add one line to your root layout (usually `app/layout.tsx`):

```tsx
// app/layout.tsx
import "@your-org/hosted-lemonslice-call/styles.css";
```

The CSS is prebuilt and scoped to the component, so it doesn't touch the rest of your
site — with or without Tailwind in your app.

## 6. Render it

`<LemonSliceCall>` opens with a pre-call screen. The visitor can choose a voice
and video model, then start the session with **Start call**. **FaceTime Lite** uses
`cwm-1-lite`; **FaceTime** uses `cwm-1`; **Roleplay** adds on-camera actions. Hanging
up ends the session, returns to that screen, and calls `onEnded`.

Without a `models` prop the dropdown offers FaceTime Lite and FaceTime.
Pass `models` to pick the order, the default (first in the list), and a subtitle
for each row.

```tsx
<LemonSliceCall
  startCallUrl="/api/lemonslice/start-call"
  agentImageUrl="https://cdn.example.com/avatar.png"
  models={[
    "roleplay",
    { model: "premium", description: "Sharper video" },
    "standard",
  ]}
/>
```

Each entry is an id (`"roleplay"`, `"premium"`, or `"standard"`) or
`{ model, label?, description?, transcriptOpen? }`. Keep descriptions to a few words; the
menu is narrow and clips the rest. Repeats and unknown ids are dropped. A single entry hides
the dropdown. `transcriptOpen` sets whether the chat starts open; on for Roleplay only by default.

Before a call, the portrait is re-framed so it suits the video model. The crop for the
selected model is prepared once per image through your `/api/lemonslice/avatar-variant` route
(copy it from `example/app/api/lemonslice/avatar-variant/route.ts`) and cached by LemonSlice.
If the image has no face, the call setup shows a warning. Pass `avatarVariants={false}` to use
the image as is.

The component fills its parent. Give that parent a height.

```tsx
"use client";

import { useState } from "react";
import { LemonSliceCall } from "@your-org/hosted-lemonslice-call";

export default function Page() {
  const [open, setOpen] = useState(false);

  if (!open) {
    return <button onClick={() => setOpen(true)}>Video call</button>;
  }

  return (
    <div style={{ height: "100dvh" }}>
      <LemonSliceCall
        startCallUrl="/api/lemonslice/start-call"
        agentImageUrl="https://cdn.example.com/avatar.png"
        voiceId="0984f8581bbb4e5e980a990abb865874"
      />
    </div>
  );
}
```

If the room request fails, the component shows **Try again** and calls `onEnded`. It does not retry on its own.

| Prop | |
| --- | --- |
| `startCallUrl` | Your start-call endpoint from step 4. |
| `agentImageUrl` | Portrait shown before the video starts, and as the glow behind the stage. Use the same URL as `agentImageUrl` on the room. |
| `voiceId` | Optional. Fish Audio voice for **Suggested**, sent when the call starts. Use the same ID as `voiceId` on the room. |
| `onEnded` | Optional. Called when the call ends. |
| `models` | Optional. Video models in dropdown order, first is default. Ids or `{ model, label?, description?, transcriptOpen? }`. Defaults to `["standard", "premium"]`. `"voice"` is voice only (sent as model `none`): no avatar video, the image in a circle. No webhooks are sent for voice-only calls yet. |
| `aspectRatio` | Optional. Shape of the avatar video: `"2x3"` (default), or `"9x16"` to fill more of a phone screen. Works on every video model. At `"9x16"` the image gets its own chest-up crop, which takes about 20 seconds the first time an image is used. Sent to the agent as `agent_overrides.aspect_ratio`. |
| `theme` | `system` (default), `light`, or `dark`. |
| `drift` | Slow float of the portrait. Off by default. |
| `glint` | Sparkles in front of the portrait. Off by default. |
| `edgeFade` | Dissolves the frame into the backdrop. Off by default. |
| `captions` | Shows what the visitor is saying on the video while the transcript is closed. On by default. |
| `suggestions` | Optional. Roleplay only. Pills on the video once it is live; omit for none. A string, or `{ label, chatMessage?, turns?, sticky?, image?, roleplayPrompt? }`: `chatMessage` is sent as the visitor's line in place of the label, for a longer description than fits a pill; `turns` hides the pill after that many visitor messages (omit to keep it); `sticky` keeps an action pill after a tap so it can be tapped again (by default it leaves); `image` makes it a scene change ending on that public `https://` image, which then stays as the reference; `roleplayPrompt` replaces the default scene clip prompt. The pill for the current image is hidden, and all pills are disabled while an action is in flight. |
| `voicePipelinePicker` | Optional. Debug. Shows a **Debug** pill in the top-left corner of the call setup that opens a voice pipeline menu: cascaded (STT, LLM, TTS) or realtime (speech to speech), and each model, plus Translate transcript (Off or a language; Off by default). The pick is sent with the call; the handler uses it only with `allowVoicePipelinePick`. Off by default. |
| `voicePipelinePickerStart` | Optional. Debug. What the debug menu starts on: `{ voicePipeline?, replyLanguage?, subtitlesTranslateTo? }`, usually the same values as the room's `agentOverrides`, so an untouched menu sends those. Defaults to the default pipeline with translation off. |
| `avatarVariants` | Optional. Re-frames the portrait for the video model, once per image, then cached. On by default; `false` uses the image as is. |
| `className` | Optional, for positioning. |

That's it. You're done.

---

## Making it look the way you want

| Edit | |
| --- | --- |
| `src/styles.css` | Colors and fonts. |
| `src/ui/` | Layout, buttons, icons. Plain Tailwind. |
| `src/core/`, `src/server/` | Interface files. No edits necessary. |

After editing, rebuild and restart your dev server:

```bash
pnpm build
cd ../your-app && rm -rf .next && pnpm dev
```

---

## Moderation

`src/ui/moderation.ts` provides hooks for real-time moderation of user and agent speech:

- `onUserTranscript(transcript, sessionId)`
- `onAgentTranscript(transcript, sessionId)`

If your moderation service determines that a call needs to be terminated, call the LemonSlice [Control a session](https://lemonslice.com/docs/api-reference/control-session) endpoint from your server with the LemonSlice `session_id` and a `terminate` event:

```bash
curl --request POST \
  --url https://lemonslice.com/api/liveai/sessions/{session_id}/control \
  --header 'Content-Type: application/json' \
  --header 'X-API-Key: <api-key>' \
  --data '{
    "event": "terminate"
  }'
```
