import { useEffect, useRef, useState } from "react";
import {
  defaultPipeline,
  isLive3,
  isLive3Language,
  SUBTITLE_LANGUAGES,
  VOICE_PIPELINE_MODELS,
  VOICE_PIPELINE_TYPES,
  type VoicePipeline,
  type VoicePipelineModel,
  type VoicePipelineType,
} from "../core/voicePipelines";
import { Select, type SelectOption } from "./Select";
import type { LemonSliceAspectRatio } from "./videoModels";

const TYPE_OPTIONS: SelectOption<VoicePipelineType>[] = VOICE_PIPELINE_TYPES.map(({ type, label, description }) => ({
  value: type,
  label,
  description,
}));

const options = (models: readonly VoicePipelineModel[]): SelectOption<string>[] =>
  models.map(({ id, label, description }) => ({ value: id, label, ...(description ? { description } : {}) }));

const LANGUAGE_OPTIONS = SUBTITLE_LANGUAGES.map(({ tag, label }) => ({ value: tag, label, description: tag }));
const SUBTITLE_OPTIONS: SelectOption<string>[] = [{ value: "off", label: "Off" }, ...LANGUAGE_OPTIONS];
const REPLY_LANGUAGE_OPTIONS: SelectOption<string>[] = [
  { value: "auto", label: "Auto-detect", description: "Replies in the visitor's language" },
  ...LANGUAGE_OPTIONS,
];

// Live 3 has no auto, and speaks only some of them.
const LIVE_3_LANGUAGE_OPTIONS = LANGUAGE_OPTIONS.filter(({ value }) => isLive3Language(value));

const ASPECT_RATIO_OPTIONS: SelectOption<LemonSliceAspectRatio>[] = [
  { value: "2x3", label: "2:3" },
  { value: "9x16", label: "9:16", description: "Taller, for phones" },
];

const typeLabel = (type: VoicePipelineType) => VOICE_PIPELINE_TYPES.find((entry) => entry.type === type)?.label ?? type;

/** Debug menu floating in the corner of the call: which voice pipeline the call runs on. */
export function VoicePipelineDebug({
  pipeline,
  onChange,
  subtitleLanguage,
  onSubtitleLanguageChange,
  replyLanguage,
  onReplyLanguageChange,
  aspectRatio,
  onAspectRatioChange,
}: {
  pipeline: VoicePipeline;
  onChange: (pipeline: VoicePipeline) => void;
  /** "off", or a BCP 47 tag. */
  subtitleLanguage: string;
  onSubtitleLanguageChange: (tag: string) => void;
  /** "auto", or a BCP 47 tag. */
  replyLanguage: string;
  onReplyLanguageChange: (tag: string) => void;
  aspectRatio: LemonSliceAspectRatio;
  onAspectRatioChange: (aspectRatio: LemonSliceAspectRatio) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const change = (next: VoicePipeline) => {
    onChange(next);
    if (isLive3(next) && !isLive3Language(replyLanguage)) onReplyLanguageChange("en");
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // An open dropdown handles its own Escape first; only a second one closes the panel.
      if (event.key === "Escape" && !event.defaultPrevented) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="ls-debug">
      <button
        type="button"
        className="ls-debug-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="ls-debug-dot" aria-hidden />
        Debug · {typeLabel(pipeline.type)}
      </button>
      {open && (
        <div className="ls-debug-panel" role="group" aria-label="Voice pipeline">
          <Select
            label="Pipeline"
            value={pipeline.type}
            options={TYPE_OPTIONS}
            onChange={(type) => {
              if (type !== pipeline.type) change(defaultPipeline(type));
            }}
          />
          {pipeline.type === "realtime" ? (
            <Select
              label="Speech to speech"
              value={pipeline.model}
              options={options(VOICE_PIPELINE_MODELS.realtime)}
              onChange={(model) => change({ type: "realtime", model })}
            />
          ) : (
            <>
              <Select
                label="STT"
                value={pipeline.stt.model}
                options={options(VOICE_PIPELINE_MODELS.stt)}
                onChange={(model) => onChange({ ...pipeline, stt: { model } })}
              />
              <Select
                label="LLM"
                value={pipeline.llm.model}
                options={options(VOICE_PIPELINE_MODELS.llm)}
                onChange={(model) => onChange({ ...pipeline, llm: { model } })}
              />
              <Select
                label="TTS"
                value={pipeline.tts.model}
                options={options(VOICE_PIPELINE_MODELS.tts)}
                onChange={(model) => onChange({ ...pipeline, tts: { ...pipeline.tts, model } })}
              />
            </>
          )}
          <Select
            label="Reply language"
            value={replyLanguage}
            options={isLive3(pipeline) ? LIVE_3_LANGUAGE_OPTIONS : REPLY_LANGUAGE_OPTIONS}
            onChange={onReplyLanguageChange}
          />
          <Select
            label="Translate transcript"
            value={subtitleLanguage}
            options={SUBTITLE_OPTIONS}
            onChange={onSubtitleLanguageChange}
          />
          <Select label="Video shape" value={aspectRatio} options={ASPECT_RATIO_OPTIONS} onChange={onAspectRatioChange} />
        </div>
      )}
    </div>
  );
}
