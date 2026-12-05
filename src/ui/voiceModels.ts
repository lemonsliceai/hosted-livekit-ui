import type { SelectOption } from "./Select";

/** Speech model for the call, sent as `tts_model`. */
export type LemonSliceVoiceModel =
  | "elevenlabs/eleven_v4_turbo"
  | "fishaudio/drama-3"
  | "fishaudio/live-3"
  | "fishaudio/s2.1-pro";

export const VOICE_MODELS: Record<LemonSliceVoiceModel, { label: string; description: string }> = {
  "elevenlabs/eleven_v4_turbo": { label: "ElevenLabs v4 Turbo", description: "ElevenLabs voices" },
  "fishaudio/drama-3": { label: "Fish Drama 3", description: "Expressive" },
  "fishaudio/live-3": { label: "Fish Live 3", description: "Full-duplex voice agent" },
  "fishaudio/s2.1-pro": { label: "Fish 2.1 Pro", description: "Default" },
};

export function resolveVoiceModels(models: readonly LemonSliceVoiceModel[] | undefined): SelectOption<LemonSliceVoiceModel>[] {
  const rows: SelectOption<LemonSliceVoiceModel>[] = [];
  for (const model of models ?? []) {
    if (!Object.prototype.hasOwnProperty.call(VOICE_MODELS, model)) continue;
    if (rows.some((row) => row.value === model)) continue;
    rows.push({ value: model, ...VOICE_MODELS[model] });
  }
  return rows;
}

/** Models with their own voice list instead of the Fish voices. */
export function modelVoices(model: LemonSliceVoiceModel | null | undefined) {
  if (model?.startsWith("elevenlabs/")) return { voices: ELEVENLABS_VOICES, previews: ELEVENLABS_PREVIEWS };
  if (model === "fishaudio/live-3") return { voices: LIVE3_VOICES, previews: {} as Record<string, string> };
  return null;
}

export const LIVE3_VOICES: SelectOption<string>[] = [
  { value: "1c8ce946e6c847e6a3b32a88cce2a1e4", label: "Clara", description: "Female", group: "female" },
  { value: "ea43bb2019214265a675f69fe4bcc14e", label: "Nora", description: "Female", group: "female" },
  { value: "95df3b76803249da8b36795a55e9a535", label: "Harper", description: "Female", group: "female" },
  { value: "c4e84d4cd97b4153bcd78560460f1c61", label: "Patricia", description: "Female", group: "female" },
  { value: "a47bfeff3bc1493cb92a04c8fe4eb762", label: "Owen", description: "Male", group: "male" },
  { value: "b905eff67d954eb7bbe0754e6e62b3ea", label: "Marco", description: "Male", group: "male" },
  { value: "f022291776c7474eb71403c454142ba6", label: "Milo", description: "Male", group: "male" },
  { value: "c2bc3b0c9c7943f3a49e5b7cdb730792", label: "Jonah", description: "Male", group: "male" },
];

export const ELEVENLABS_VOICES: SelectOption<string>[] = [
  { value: "EXAVITQu4vr4xnSDxMaL", label: "Sarah", description: "Female, confident and warm", group: "female" },
  { value: "hpp4J3VqNfWAUOO0d1Us", label: "Bella", description: "Female, bright and warm", group: "female" },
  { value: "FGY2WhTYpPnrIDTdsKH5", label: "Laura", description: "Female, quirky enthusiast", group: "female" },
  { value: "SAz9YHcvj6GT2YYXdXww", label: "River", description: "Neutral, relaxed" },
  { value: "CwhRBWXzGAHq8TQ4Fs17", label: "Roger", description: "Male, laid-back and casual", group: "male" },
  { value: "IKne3meq5aSn9XLyUdCD", label: "Charlie", description: "Male, energetic Australian", group: "male" },
  { value: "JBFqnCBsd6RMkjVDRZzb", label: "George", description: "Male, warm British", group: "male" },
  { value: "N2lVS1w4EtoT3dr4eOWO", label: "Callum", description: "Male, husky", group: "male" },
];

export const ELEVENLABS_PREVIEWS: Record<string, string> = {
  EXAVITQu4vr4xnSDxMaL:
    "https://storage.googleapis.com/eleven-public-prod/premade/voices/EXAVITQu4vr4xnSDxMaL/01a3e33c-6e99-4ee7-8543-ff2216a32186.mp3",
  hpp4J3VqNfWAUOO0d1Us:
    "https://storage.googleapis.com/eleven-public-prod/premade/voices/hpp4J3VqNfWAUOO0d1Us/dab0f5ba-3aa4-48a8-9fad-f138fea1126d.mp3",
  SAz9YHcvj6GT2YYXdXww:
    "https://storage.googleapis.com/eleven-public-prod/premade/voices/SAz9YHcvj6GT2YYXdXww/e6c95f0b-2227-491a-b3d7-2249240decb7.mp3",
  CwhRBWXzGAHq8TQ4Fs17:
    "https://storage.googleapis.com/eleven-public-prod/premade/voices/CwhRBWXzGAHq8TQ4Fs17/58ee3ff5-f6f2-4628-93b8-e38eb31806b0.mp3",
  N2lVS1w4EtoT3dr4eOWO:
    "https://storage.googleapis.com/eleven-public-prod/premade/voices/N2lVS1w4EtoT3dr4eOWO/ac833bd8-ffda-4938-9ebc-b0f99ca25481.mp3",
};
