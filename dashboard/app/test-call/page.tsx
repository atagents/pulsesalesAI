"use client";
import { useEffect, useRef, useState } from "react";
import { api, Lead, Call } from "@/lib/api";
import {
  VoiceTier,
  TIER_BY_VALUE,
  getAccountDefaultTier,
} from "@/lib/voiceTiers";

const REALTIME_BASE = "https://api.openai.com/v1/realtime/calls";

// `marin` and `cedar` are OpenAI's flagship gpt-realtime voices — designed
// specifically for the Realtime API and recommended for production telephony.
// They generally sound the most human; sage/ash/coral are the next tier.
const VOICES = [
  { value: "marin",   label: "Marin — flagship, telephony-optimized ★" },
  { value: "cedar",   label: "Cedar — flagship, warm & confident ★" },
  { value: "sage",    label: "Sage — calm & thoughtful" },
  { value: "ash",     label: "Ash — warm & natural" },
  { value: "coral",   label: "Coral — friendly & energetic" },
  { value: "verse",   label: "Verse — expressive" },
  { value: "ballad",  label: "Ballad — gentle" },
  { value: "alloy",   label: "Alloy (original default)" },
  { value: "nova",    label: "Nova — neutral" },
  { value: "onyx",    label: "Onyx — deep & rich" },
  { value: "echo",    label: "Echo" },
  { value: "shimmer", label: "Shimmer — soft" },
  { value: "fable",   label: "Fable" },
];

const OUTCOME_OPTIONS = [
  { label: "Qualified",      trigger: "qualified" },
  { label: "Not interested", trigger: "not_interested" },
  { label: "Callback",       trigger: "callback" },
  { label: "Voicemail",      trigger: "voicemail" },
  { label: "No answer",      trigger: "no_answer" },
];

const TONES = [
  { value: "default",      label: "Default — friendly B2B sales" },
  { value: "professional", label: "Professional — businesslike, formal" },
  { value: "friendly",     label: "Friendly — warm, peer-to-peer" },
  { value: "energetic",    label: "Energetic — upbeat, positive" },
  { value: "calm",         label: "Calm — unhurried, quiet confidence" },
  { value: "consultative", label: "Consultative — advisor, not pitcher" },
];

const SPEEDS = [
  { value: "normal", label: "Normal pace" },
  { value: "slow",   label: "Slow & deliberate" },
  { value: "fast",   label: "Brisk & efficient" },
];

// Full list of languages OpenAI Realtime supports well (Whisper-based STT
// covers ~99 languages, but some have noticeably worse accuracy on phone
// audio). Grouped by quality tier. Use the ISO 639-1 code as the value.
const LANGUAGES = [
  { value: "",    label: "English (default)" },
  // Major business languages — production-grade quality
  { value: "es",  label: "Spanish" },
  { value: "zh",  label: "Mandarin (中文)" },
  { value: "hi",  label: "Hindi (हिन्दी)" },
  { value: "ar",  label: "Arabic (العربية)" },
  { value: "fr",  label: "French (Français)" },
  { value: "de",  label: "German (Deutsch)" },
  { value: "pt",  label: "Portuguese (Português)" },
  { value: "ru",  label: "Russian (Русский)" },
  { value: "ja",  label: "Japanese (日本語)" },
  { value: "it",  label: "Italian (Italiano)" },
  { value: "ko",  label: "Korean (한국어)" },
  // Strong support — second tier
  { value: "nl",  label: "Dutch (Nederlands)" },
  { value: "pl",  label: "Polish (Polski)" },
  { value: "tr",  label: "Turkish (Türkçe)" },
  { value: "id",  label: "Indonesian (Bahasa Indonesia)" },
  { value: "vi",  label: "Vietnamese (Tiếng Việt)" },
  { value: "th",  label: "Thai (ไทย)" },
  { value: "sv",  label: "Swedish (Svenska)" },
  { value: "da",  label: "Danish (Dansk)" },
  { value: "no",  label: "Norwegian (Norsk)" },
  { value: "fi",  label: "Finnish (Suomi)" },
  { value: "cs",  label: "Czech (Čeština)" },
  { value: "el",  label: "Greek (Ελληνικά)" },
  { value: "he",  label: "Hebrew (עברית)" },
  { value: "uk",  label: "Ukrainian (Українська)" },
  { value: "ro",  label: "Romanian (Română)" },
  { value: "hu",  label: "Hungarian (Magyar)" },
  { value: "bg",  label: "Bulgarian (Български)" },
  { value: "hr",  label: "Croatian (Hrvatski)" },
  { value: "sk",  label: "Slovak (Slovenčina)" },
  { value: "sl",  label: "Slovenian (Slovenščina)" },
  { value: "lt",  label: "Lithuanian (Lietuvių)" },
  { value: "lv",  label: "Latvian (Latviešu)" },
  { value: "et",  label: "Estonian (Eesti)" },
  { value: "ms",  label: "Malay (Bahasa Melayu)" },
  { value: "tl",  label: "Filipino (Tagalog)" },
  { value: "fa",  label: "Persian (فارسی)" },
  { value: "ur",  label: "Urdu (اردو)" },
  { value: "bn",  label: "Bengali (বাংলা)" },
  { value: "ta",  label: "Tamil (தமிழ்)" },
  { value: "te",  label: "Telugu (తెలుగు)" },
  { value: "mr",  label: "Marathi (मराठी)" },
  { value: "sw",  label: "Swahili (Kiswahili)" },
];

// Environment presets that bundle the right VAD settings for common
// scenarios. The default `server_vad` with `threshold: 0.5` is too sensitive
// for anything but a perfectly quiet room — these presets are what you
// actually want in real use. Picked by clicking, then sliders unlock if
// you want to fine-tune.
type EnvPreset = "quiet" | "office" | "noisy" | "phone" | "interview" | "custom";

const ENV_PRESETS: Record<EnvPreset, {
  label: string;
  description: string;
  threshold: number;          // 0-1, server_vad sensitivity
  prefixPaddingMs: number;
  silenceDurationMs: number;
  interruptResponse: boolean; // false = agent finishes its turn no matter what
  vadType: "server_vad" | "semantic_vad";
  semanticEagerness?: "low" | "medium" | "high";
}> = {
  quiet: {
    label: "Quiet room",
    description: "Home office, no background noise. Default sensitivity.",
    threshold: 0.5, prefixPaddingMs: 300, silenceDurationMs: 800,
    interruptResponse: true, vadType: "server_vad",
  },
  office: {
    label: "Open office",
    description: "Some keyboard noise, distant voices. Moderate sensitivity.",
    threshold: 0.65, prefixPaddingMs: 350, silenceDurationMs: 900,
    interruptResponse: true, vadType: "semantic_vad", semanticEagerness: "low",
  },
  noisy: {
    label: "Noisy / café",
    description: "TV, traffic, multiple voices. Aggressive noise rejection. Agent won't be cut off mid-sentence.",
    threshold: 0.78, prefixPaddingMs: 400, silenceDurationMs: 1200,
    interruptResponse: false, vadType: "server_vad",
  },
  phone: {
    label: "Phone line / cellular",
    description: "Compressed audio, line noise. Tuned for narrow-band speech. Recommended for real calls.",
    threshold: 0.72, prefixPaddingMs: 400, silenceDurationMs: 850,
    interruptResponse: true, vadType: "semantic_vad", semanticEagerness: "low",
  },
  interview: {
    label: "Demo / interview",
    description: "Long thoughtful answers. Agent waits patiently and never interrupts.",
    threshold: 0.7, prefixPaddingMs: 500, silenceDurationMs: 1500,
    interruptResponse: false, vadType: "semantic_vad", semanticEagerness: "low",
  },
  custom: {
    label: "Custom",
    description: "Manual tuning — adjust the sliders below.",
    threshold: 0.5, prefixPaddingMs: 300, silenceDurationMs: 800,
    interruptResponse: true, vadType: "server_vad",
  },
};

function buildBehaviorGuidance(opts: {
  tone: string; speed: string; language: string; opener: string;
}): string {
  const parts: string[] = [];
  if (opts.tone === "professional") parts.push("Adopt a professional, businesslike tone. Avoid slang and fillers.");
  if (opts.tone === "friendly")     parts.push("Be warm and friendly — talk like a peer, not a salesperson.");
  if (opts.tone === "energetic")    parts.push("Sound upbeat and energetic. Bring positive energy without being pushy.");
  if (opts.tone === "calm")         parts.push("Speak calmly and unhurriedly. Project quiet confidence and create space for the prospect to think.");
  if (opts.tone === "consultative") parts.push("Act as a consultant, not a salesperson. Ask first, advise second, pitch only if invited.");
  if (opts.speed === "slow")        parts.push("Speak slowly and deliberately. Pause between ideas.");
  if (opts.speed === "fast")        parts.push("Speak briskly and efficiently. No wasted words.");
  if (opts.language)                parts.push(`Conduct the entire call in the language with code "${opts.language}", regardless of which language the prospect uses first.`);
  if (opts.opener.trim())           parts.push(`Open the call with exactly: "${opts.opener.trim()}"`);
  return parts.join("\n");
}

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function TestCallPage() {
  const [leads, setLeads]           = useState<Lead[]>([]);
  const [leadId, setLeadId]         = useState<string>("");
  const [status, setStatus]         = useState<string>("idle");
  const [transcript, setTranscript] = useState<{ who: "agent" | "user"; text: string }[]>([]);
  const [partialAgent, setPartialAgent] = useState<string>("");
  const [elapsed, setElapsed]       = useState<number>(0);
  const [err, setErr]               = useState<string | null>(null);
  const [toast, setToast]           = useState<{ msg: string; ok: boolean } | null>(null);
  const [postCall, setPostCall]     = useState<{ leadId: string } | null>(null);

  const [mics, setMics]             = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId]           = useState<string>("");
  const [scriptHint, setScriptHint] = useState<string>("");
  const [selectedVoice, setSelectedVoice] = useState<string>("marin");
  // OpenAI Realtime model picker — list pulled live from the API.
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [tone, setTone]             = useState<string>("default");
  const [speed, setSpeed]           = useState<string>("normal");
  const [language, setLanguage]     = useState<string>("");
  const [opener, setOpener]         = useState<string>("");
  const [muted, setMuted]           = useState<boolean>(false);
  const [echoCancel, setEchoCancel] = useState<boolean>(true);
  const [noiseSuppress, setNoiseSuppress] = useState<boolean>(true);
  const [envPreset, setEnvPreset]   = useState<EnvPreset>("office");
  const [vadMode, setVadMode]       = useState<"server_vad" | "semantic_vad">("semantic_vad");
  const [vadEagerness, setVadEagerness] = useState<"low" | "medium" | "high">("low");
  const [vadThreshold, setVadThreshold]         = useState<number>(0.65);
  const [vadSilenceMs, setVadSilenceMs]         = useState<number>(900);
  const [vadPrefixMs, setVadPrefixMs]           = useState<number>(350);
  const [interruptResponse, setInterruptResponse] = useState<boolean>(true);
  // Push-to-talk: mic stays muted unless user is actively pressing the
  // PTT button. Bulletproof against any unwanted interruption — only
  // explicit user input reaches OpenAI.
  const [pttMode, setPttMode]   = useState<boolean>(false);
  const [pttHeld, setPttHeld]   = useState<boolean>(false);
  const [tier, setTier]             = useState<VoiceTier>("balanced");
  const [eventCount, setEventCount] = useState<number>(0);
  const [lastEvent, setLastEvent]   = useState<string>("none");
  const [falseInterruptions, setFalseInterruptions] = useState<number>(0);
  const [debugLog, setDebugLog]     = useState<string[]>([]);

  const pcRef          = useRef<RTCPeerConnection | null>(null);
  const audioRef       = useRef<HTMLAudioElement | null>(null);
  const dcRef          = useRef<RTCDataChannel | null>(null);
  const micRef         = useRef<MediaStream | null>(null);
  const callRef        = useRef<Call | null>(null);
  const transcriptRef  = useRef<{ who: "agent" | "user"; text: string }[]>([]);
  const partialRef     = useRef<string>("");
  // Mirror of partialRef but for the USER side. The transcription API streams
  // user audio one or two characters per delta event — if we logged each
  // delta as a separate transcript line, the UI would show "Р", "ок", "." in
  // separate rows. Instead we accumulate deltas here and finalize on the
  // `conversation.item.input_audio_transcription.completed` event.
  const partialUserRef = useRef<string>("");
  const [partialUser, setPartialUser] = useState<string>("");
  // Tracks how many times the agent's response was actually interrupted —
  // server-emitted, not inferred. Distinguishes real interruption from the
  // agent simply finishing its turn.
  const [serverCancellations, setServerCancellations] = useState<number>(0);
  // Used to detect "false interruptions": the agent had been speaking for less
  // than ~500ms before the user's VAD fired. Often a cough, breath, or echo —
  // not a real attempt to take the turn. We don't auto-correct, just count.
  const lastDeltaTsRef = useRef<number>(0);
  const turnStartTsRef = useRef<number>(0);

  // ── Refs that mirror state, so the data-channel onmessage handler (which
  //    captures closures at startCall time) can read up-to-date values
  //    after the user toggles a knob. Without these, the handler keeps
  //    seeing the initial state forever.
  const interruptResponseRef = useRef<boolean>(true);
  const mutedRef             = useRef<boolean>(false);
  const agentSpeakingRef     = useRef<boolean>(false);
  const pttModeRef           = useRef<boolean>(false); // push-to-talk mode
  useEffect(() => { interruptResponseRef.current = interruptResponse; }, [interruptResponse]);
  useEffect(() => { mutedRef.current             = muted; },            [muted]);
  useEffect(() => { pttModeRef.current           = pttMode; },          [pttMode]);

  // PTT: when push-to-talk mode toggles on, mute the mic immediately.
  // When the user holds the PTT button, unmute. Release = mute again.
  useEffect(() => {
    if (status !== "live") return;
    if (pttMode) {
      setMicEnabled(pttHeld && !muted);
    } else if (!muted && !agentSpeakingRef.current) {
      setMicEnabled(true);
    }
  }, [pttMode, pttHeld, status, muted]);

  // The exact session payload we sent — surfaced in the UI so users can see
  // what's currently active and verify their knobs took effect.
  const [activeSessionConfig, setActiveSessionConfig] = useState<any>(null);
  // What OpenAI actually accepted (from session.updated event). If this
  // diverges from activeSessionConfig, we know our session.update didn't land.
  const [acceptedSessionConfig, setAcceptedSessionConfig] = useState<any>(null);
  const [lastSaveError, setLastSaveError] = useState<string | null>(null);
  // Full raw event stream for diagnostic export.
  const rawEventsRef = useRef<any[]>([]);

  // Auto-dismiss toast after 3 s
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  // Builds and sends the session.update payload to OpenAI Realtime.
  //
  // CRITICAL: gpt-realtime-2 reads turn_detection from
  //   session.audio.input.turn_detection
  // The legacy beta API used session.turn_detection at the top level — that
  // path is silently IGNORED by gpt-realtime-2, which is why VAD knobs and
  // interrupt_response had no visible effect before. We send BOTH paths so
  // the right one wins regardless of which API generation is live.
  function sendSessionUpdate(dc: RTCDataChannel | null, voice?: string) {
    if (!dc || dc.readyState !== "open") return;
    const turnDetection: any = vadMode === "semantic_vad"
      ? {
          type: "semantic_vad",
          eagerness: vadEagerness,
          interrupt_response: interruptResponse,
          create_response: true,
        }
      : {
          type: "server_vad",
          threshold: vadThreshold,
          prefix_padding_ms: vadPrefixMs,
          silence_duration_ms: vadSilenceMs,
          interrupt_response: interruptResponse,
          create_response: true,
        };

    // ── gpt-realtime-2 format ──────────────────────────────────────────────
    // CRITICAL: only the new `audio.input.*` and `audio.output.*` paths are
    // accepted. Sending the legacy `session.turn_detection` or
    // `session.input_audio_transcription` makes the API REJECT the entire
    // payload with "Unknown parameter" — verified in event dumps. So we
    // send ONLY the new format.
    //
    // Transcription model: `gpt-4o-transcribe` is the gpt-realtime-2 native
    // streaming transcriber (better than whisper-1 for low-latency phone
    // audio). The API will tell us in an `error` event if this model name
    // changes — surfaced in the debug log.
    const session: any = {
      type: "realtime",
      audio: {
        input: {
          transcription: { model: "gpt-4o-transcribe" },
          turn_detection: turnDetection,
        },
      },
    };
    // Voice can only be set ONCE per session, before first audio output.
    if (voice) {
      session.audio.output = { voice };
    }

    const payload = { type: "session.update", session };
    try {
      dc.send(JSON.stringify(payload));
      setActiveSessionConfig(session);
      setDebugLog(prev => [
        ...prev.slice(-39),
        `${new Date().toLocaleTimeString()} → session.update ${turnDetection.type}${
          turnDetection.type === "server_vad" ? ` thr=${turnDetection.threshold}` : ` eager=${turnDetection.eagerness}`
        } interrupt=${interruptResponse}${voice ? ` voice=${voice}` : ""}`,
      ]);
    } catch (e) {
      console.warn("session.update failed", e);
    }
  }

  // Live-update VAD settings during an active call. Voice changes don't apply
  // mid-call (locked after first audio output), so we don't pass `voice`.
  useEffect(() => {
    if (status !== "live") return;
    sendSessionUpdate(dcRef.current);
    // If user re-enables interrupts mid-call, make sure mic comes back on.
    if (interruptResponse && !muted) setMicEnabled(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vadMode, vadEagerness, vadThreshold, vadSilenceMs, vadPrefixMs, interruptResponse]);

  // When the user picks an environment preset, apply its bundled VAD settings
  // to all the underlying state. They can still override individual sliders
  // afterwards (which auto-flips them to "Custom").
  function applyPreset(p: EnvPreset) {
    setEnvPreset(p);
    if (p === "custom") return;
    const cfg = ENV_PRESETS[p];
    setVadMode(cfg.vadType);
    setVadEagerness(cfg.semanticEagerness ?? "low");
    setVadThreshold(cfg.threshold);
    setVadSilenceMs(cfg.silenceDurationMs);
    setVadPrefixMs(cfg.prefixPaddingMs);
    setInterruptResponse(cfg.interruptResponse);
  }

  // Live call duration counter
  useEffect(() => {
    if (status !== "live") { setElapsed(0); return; }
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, [status]);

  // Periodic auto-save during a live call. Preserves transcript progress so
  // even if the user closes the tab or the hangup flow fails, whatever was
  // captured up to that point is already in the database.
  useEffect(() => {
    if (status !== "live") return;
    const id = setInterval(async () => {
      if (!callRef.current || transcriptRef.current.length === 0) return;
      const lines = transcriptRef.current
        .map(t => (t.who === "agent" ? "Agent: " : "User:  ") + t.text)
        .join("\n");
      try {
        await api.saveTranscript(callRef.current.id, {
          transcript: lines,
          summary: `Auto-save mid-call. ${transcriptRef.current.length} turns so far.`,
          status: "in_progress",
          end_call: false,
        });
        setDebugLog(prev => [
          ...prev.slice(-39),
          `${new Date().toLocaleTimeString()} ↻ auto-save (${transcriptRef.current.length} turns)`,
        ]);
      } catch (e: any) {
        setDebugLog(prev => [
          ...prev.slice(-39),
          `${new Date().toLocaleTimeString()} ↻ auto-save FAILED: ${e?.message || e}`,
        ]);
      }
    }, 20000);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => {
    setTier(getAccountDefaultTier());
    api.listLeads()
      .then(ls => { setLeads(ls); if (ls[0]) setLeadId(ls[0].id); })
      .catch(e => setErr(e.message));
    api.realtimeModels()
      .then(r => { setModels(r.models); setSelectedModel(m => m || r.default); })
      .catch(() => {});
    refreshMics();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshMics);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshMics);
  }, []);

  // When a lead is selected, prefer their per-lead tier override.
  useEffect(() => {
    if (!leadId) return;
    const lead = leads.find(l => l.id === leadId);
    if (lead?.voice_tier) setTier(lead.voice_tier as VoiceTier);
    else setTier(getAccountDefaultTier());
  }, [leadId, leads]);

  async function refreshMics() {
    try {
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach(t => t.stop());
      } catch {}
      const devs = await navigator.mediaDevices.enumerateDevices();
      const audioIn = devs.filter(d => d.kind === "audioinput");
      setMics(audioIn);
      if (audioIn[0] && !micId) setMicId(audioIn[0].deviceId);
    } catch (e: any) {
      setErr(`Couldn't list mics: ${e?.message || e}`);
    }
  }

  async function startCall() {
    if (!leadId) return;
    setErr(null);
    setTranscript([]);
    transcriptRef.current = [];
    partialRef.current = "";
    setPartialAgent("");
    setPostCall(null);
    setEventCount(0);
    setLastEvent("none");
    setFalseInterruptions(0);
    setServerCancellations(0);
    setDebugLog([]);
    setMuted(false);
    setActiveSessionConfig(null);
    setAcceptedSessionConfig(null);
    rawEventsRef.current = [];
    lastDeltaTsRef.current = 0;
    turnStartTsRef.current = 0;
    partialUserRef.current = "";
    setPartialUser("");
    setStatus("provisioning");

    try {
      // Combine the voice/behavior guidance with the user's free-form hint so
      // they all flow through the same script_hint pipeline (appended to the
      // backend system prompt for this call only).
      const guidance = buildBehaviorGuidance({ tone, speed, language, opener });
      const combinedHint = [guidance, scriptHint.trim()].filter(Boolean).join("\n\n");
      const call = await api.triggerCall(leadId, combinedHint || undefined);
      callRef.current = call;

      const secret: any = await api.clientSecret(call.id, selectedModel || undefined);
      const token = secret.value || secret.client_secret?.value;
      if (!token) throw new Error("No ephemeral token in /client_secret response");

      setStatus("connecting");
      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      pc.ontrack = (ev) => {
        if (audioRef.current) {
          audioRef.current.srcObject = ev.streams[0];
          audioRef.current.play().catch(() => {});
        }
      };

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: echoCancel,
        noiseSuppression: noiseSuppress,
        autoGainControl: true,
      };
      if (micId) (audioConstraints as any).deviceId = { exact: micId };

      let mic: MediaStream;
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      } catch (e: any) {
        if (e?.name === "OverconstrainedError" || e?.name === "NotFoundError") {
          mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else if (e?.name === "NotAllowedError") {
          throw new Error("Microphone permission denied — click the lock icon in the address bar and allow Microphone.");
        } else {
          throw e;
        }
      }
      micRef.current = mic;
      mic.getTracks().forEach(t => pc.addTrack(t, mic));

      const dc = pc.createDataChannel("oai-events");
      dcRef.current = dc;

      // Snapshot the settings at the moment of call start so they can't drift
      // before the data channel opens. The voice in particular is locked
      // after first audio output and can't be changed live.
      const voiceAtStart = selectedVoice;
      dc.onopen = () => {
        sendSessionUpdate(dc, voiceAtStart);
      };
      dc.onmessage = (ev) => {
        try { handleRealtimeEvent(JSON.parse(ev.data)); } catch {}
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const r = await fetch(REALTIME_BASE, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/sdp" },
        body: offer.sdp,
      });
      if (!r.ok) throw new Error(`SDP exchange failed: ${r.status} ${await r.text()}`);
      await pc.setRemoteDescription({ type: "answer", sdp: await r.text() });
      setStatus("live");
    } catch (e: any) {
      setErr(e?.message || String(e));
      setStatus("idle");
      cleanup();
    }
  }

  function appendLine(who: "agent" | "user", text: string) {
    const next = [...transcriptRef.current, { who, text }];
    transcriptRef.current = next;
    setTranscript(next);
  }

  // Browser-side mic gating. Has to be applied as a side-effect on the
  // mic track because OpenAI's WebRTC pipeline doesn't reliably honor
  // interrupt_response: false. If we control the source of user audio,
  // we control whether interruption is even possible.
  function setMicEnabled(enabled: boolean) {
    micRef.current?.getAudioTracks().forEach(t => { t.enabled = enabled; });
  }

  function handleRealtimeEvent(msg: any) {
    // Counter + last-event are visible at the top of the page so the user
    // can tell at a glance whether the data channel is alive.
    setEventCount(c => c + 1);
    setLastEvent(msg.type || "(no type)");
    setDebugLog(prev => [
      ...prev.slice(-39),
      `${new Date().toLocaleTimeString()} ${msg.type}`,
    ]);

    // ── Auto-mic-gating: bulletproof browser-side interrupt prevention.
    //
    //    Reads from REFS (interruptResponseRef, mutedRef, pttModeRef) NOT
    //    state, because this handler was assigned at startCall and would
    //    otherwise see the initial state forever (closure capture bug).
    //
    //    We trigger on MULTIPLE events to be safe across API versions:
    //      Speaking-started signals: response.created, output_audio_buffer.started,
    //                                first response.audio.delta
    //      Speaking-stopped signals: response.done, response.completed,
    //                                response.cancelled, output_audio_buffer.stopped
    const isStartSignal =
      msg.type === "response.created" ||
      msg.type === "output_audio_buffer.started" ||
      msg.type === "response.output_audio_buffer.started" ||
      ((msg.type === "response.audio.delta" || msg.type === "response.output_audio.delta")
        && !agentSpeakingRef.current);
    const isStopSignal =
      msg.type === "response.done" ||
      msg.type === "response.completed" ||
      msg.type === "response.cancelled" ||
      msg.type === "output_audio_buffer.stopped" ||
      msg.type === "response.output_audio_buffer.stopped";

    if (isStartSignal) {
      agentSpeakingRef.current = true;
      // Mute mic if interrupts are disabled OR push-to-talk mode is on and PTT isn't held
      const shouldMute = !interruptResponseRef.current || pttModeRef.current;
      if (shouldMute && !mutedRef.current) {
        setMicEnabled(false);
        setDebugLog(prev => [...prev.slice(-39),
          `${new Date().toLocaleTimeString()} 🔇 mic auto-muted (agent speaking, interrupt=${interruptResponseRef.current})`]);
      }
    } else if (isStopSignal) {
      agentSpeakingRef.current = false;
      // Re-enable mic only if the user hasn't manually muted AND PTT isn't on
      if (!mutedRef.current && !pttModeRef.current) {
        setMicEnabled(true);
        setDebugLog(prev => [...prev.slice(-39),
          `${new Date().toLocaleTimeString()} 🎙 mic auto-unmuted (agent done)`]);
      }
    }

    // Append every raw event to a ref-backed buffer so the user can dump
    // the entire event stream for diagnostics. Cap at 500 to avoid memory blow-up.
    rawEventsRef.current = [...rawEventsRef.current.slice(-499), {
      ts: new Date().toISOString(),
      ...msg,
    }];

    // ── session.updated confirms what OpenAI actually accepted ─────────────
    // If we sent interrupt_response: false but the response shows true, the
    // wrong config path was used. Surface the confirmed value so the user
    // can see whether the setting really took effect.
    if (msg.type === "session.updated" || msg.type === "session.created") {
      const acceptedTd =
        msg.session?.audio?.input?.turn_detection ||
        msg.session?.turn_detection ||
        null;
      if (acceptedTd) {
        setAcceptedSessionConfig({
          turn_detection: acceptedTd,
          voice: msg.session?.audio?.output?.voice || msg.session?.voice,
          source: msg.type,
        });
        setDebugLog(prev => [
          ...prev.slice(-39),
          `${new Date().toLocaleTimeString()} ✓ ${msg.type} accepted: ${acceptedTd.type} interrupt=${acceptedTd.interrupt_response}`,
        ]);
      }
    }

    // ── error events from server ──────────────────────────────────────────
    if (msg.type === "error" && msg.error) {
      setDebugLog(prev => [
        ...prev.slice(-39),
        `${new Date().toLocaleTimeString()} ✗ ERROR: ${msg.error.code || ""} ${msg.error.message || JSON.stringify(msg.error)}`,
      ]);
    }

    // ── Track agent turn timing for false-interruption metric ────────────
    if (msg.type === "response.created") {
      turnStartTsRef.current = Date.now();
    } else if (msg.type === "response.audio.delta" || msg.type === "response.output_audio.delta") {
      lastDeltaTsRef.current = Date.now();
      if (turnStartTsRef.current === 0) turnStartTsRef.current = Date.now();
    } else if (msg.type === "input_audio_buffer.speech_started") {
      // VAD fired while agent was mid-sentence. If the agent had been speaking
      // less than 500ms, treat it as a likely false interruption (cough,
      // breath, line noise) rather than a real turn-take.
      const turnAgeMs = turnStartTsRef.current ? Date.now() - turnStartTsRef.current : 9999;
      const sinceLastDelta = lastDeltaTsRef.current ? Date.now() - lastDeltaTsRef.current : 9999;
      if (turnAgeMs > 0 && turnAgeMs < 500 && sinceLastDelta < 300) {
        setFalseInterruptions(n => n + 1);
      }
    } else if (msg.type === "response.done" || msg.type === "response.completed") {
      turnStartTsRef.current = 0;
      lastDeltaTsRef.current = 0;
      // The .status field on response.done tells us if it was cancelled
      const respStatus = msg.response?.status;
      if (respStatus === "cancelled" || respStatus === "incomplete") {
        setServerCancellations(c => c + 1);
        setDebugLog(prev => [...prev.slice(-39),
          `${new Date().toLocaleTimeString()} ⚠ agent response was ${respStatus} (server-emitted)`]);
      }
    } else if (msg.type === "response.cancelled") {
      // Explicit cancellation event (older API)
      setServerCancellations(c => c + 1);
    }

    // ── Agent transcript streaming. gpt-realtime-2 uses
    //    `response.output_audio_transcript.*`. Older models used
    //    `response.audio_transcript.*`. Handle both.
    if (
      msg.type === "response.output_audio_transcript.delta" ||
      msg.type === "response.audio_transcript.delta"
    ) {
      partialRef.current = (partialRef.current || "") + (msg.delta || "");
      setPartialAgent(partialRef.current);

    } else if (
      msg.type === "response.output_audio_transcript.done" ||
      msg.type === "response.audio_transcript.done"
    ) {
      const text = partialRef.current || msg.transcript || "";
      partialRef.current = "";
      setPartialAgent("");
      if (text) appendLine("agent", text);

    } else if (msg.type === "response.done") {
      // ── Reliable fallback ──────────────────────────────────────────────
      // response.audio_transcript.done doesn't always fire for gpt-realtime-2.
      // response.done always fires at the end of each agent turn and carries
      // the full transcript in response.output[].content[].transcript.
      const outputs: any[] = msg.response?.output ?? [];
      for (const item of outputs) {
        for (const part of (item.content ?? [])) {
          if (part.type === "audio" && part.transcript) {
            const alreadySaved = transcriptRef.current.some(
              t => t.who === "agent" && t.text === part.transcript
            );
            if (!alreadySaved) appendLine("agent", part.transcript);
          }
        }
      }
      // Clear streaming cursor regardless
      if (partialRef.current) {
        partialRef.current = "";
        setPartialAgent("");
      }

    } else if (msg.type === "conversation.item.input_audio_transcription.delta") {
      // Streaming chunks — accumulate, don't emit yet. Each delta is usually
      // 1-3 characters. Live-display them so the user sees their words appear
      // as they're transcribed, just like the agent's partial.
      partialUserRef.current = (partialUserRef.current || "") + (msg.delta || "");
      setPartialUser(partialUserRef.current);

    } else if (msg.type === "conversation.item.input_audio_transcription.completed") {
      // Final user transcript for this turn. Use the server-provided text
      // (more accurate than our delta accumulator) if available.
      const text = msg.transcript || partialUserRef.current;
      partialUserRef.current = "";
      setPartialUser("");
      if (text && text.trim()) {
        const dup = transcriptRef.current.some(t => t.who === "user" && t.text === text);
        if (!dup) {
          appendLine("user", text);
          setDebugLog(prev => [...prev.slice(-39),
            `${new Date().toLocaleTimeString()} ✓ user finalized: "${text.slice(0, 40)}..." (${text.length} chars)`]);
        }
      }
    } else if (
      msg.type === "conversation.item.input_audio_transcription.failed"
    ) {
      // Transcription failed for this turn — log it but don't break the flow
      partialUserRef.current = "";
      setPartialUser("");
      setDebugLog(prev => [...prev.slice(-39),
        `${new Date().toLocaleTimeString()} ✗ user transcription failed: ${msg.error?.message || "unknown"}`]);

    } else if (msg.type === "error") {
      console.warn("Realtime error event:", msg.error);
      if (msg.error?.code !== "invalid_value" && msg.error?.type !== "invalid_request_error") {
        setErr(`Realtime error: ${msg.error?.message || JSON.stringify(msg.error)}`);
      }

    } else if (
      // gpt-realtime-2 uses `added` and `done`; older API used `created`.
      // These fire when a conversation item is finalized — for user turns,
      // this is where the transcribed audio shows up.
      (msg.type === "conversation.item.added" ||
       msg.type === "conversation.item.done" ||
       msg.type === "conversation.item.created") && msg.item
    ) {
      const item = msg.item;
      const role: string = item.role || "";
      const content: any[] = item.content || [];
      for (const part of content) {
        // gpt-realtime-2: user audio comes back as { type: "input_audio", transcript: "..." }
        // agent audio:                                { type: "audio", transcript: "..." }
        const text: string | undefined = part.transcript || part.text;
        if (!text) continue;
        const who: "agent" | "user" = role === "user" ? "user" : "agent";
        const dup = transcriptRef.current.some(t => t.who === who && t.text === text);
        if (!dup) {
          appendLine(who, text);
          setDebugLog(prev => [...prev.slice(-39),
            `${new Date().toLocaleTimeString()} ✓ captured ${who} text via ${msg.type} (${text.length} chars)`]);
        }
      }
    }

    // ── ULTIMATE CATCH-ALL ─────────────────────────────────────────────────
    // Even if the event type is something we don't know about, scan it for
    // any field literally called `transcript` and capture it. This is what
    // saves us when OpenAI changes event names between API versions.
    // Skips events we already handled above (delta — too noisy, would dup).
    if (
      msg.type !== "response.audio_transcript.delta" &&
      msg.type !== "response.audio_transcript.done" &&
      msg.type !== "response.done" &&
      msg.type !== "conversation.item.input_audio_transcription.completed" &&
      msg.type !== "conversation.item.created"
    ) {
      const found = findTranscriptsDeep(msg);
      for (const { text, role } of found) {
        if (!text || text.length < 2) continue;
        const who: "agent" | "user" = role === "user" ? "user" : "agent";
        const dup = transcriptRef.current.some(t => t.text === text);
        if (!dup) {
          appendLine(who, text);
          setDebugLog(prev => [...prev.slice(-39),
            `${new Date().toLocaleTimeString()} 🎯 caught transcript via ${msg.type}: "${text.slice(0, 40)}..."`]);
        }
      }
    }
  }

  async function flushTranscriptToBackend(reason: "ended" | "failed") {
    if (!callRef.current) {
      setLastSaveError("flush called with no active call (callRef.current is null)");
      return;
    }
    const lines = transcriptRef.current
      .map(t => (t.who === "agent" ? "Agent: " : "User:  ") + t.text)
      .join("\n");
    const summary = transcriptRef.current.length > 0
      ? `Test call (browser). ${transcriptRef.current.length} turns.`
      : "Test call (browser). No transcript captured.";

    setLastSaveError(null);

    // PRIMARY path: direct save by DB call id. Bulletproof — UPDATE by PK.
    try {
      const saved = await api.saveTranscript(callRef.current.id, {
        transcript: lines || null,
        summary,
        status: reason === "failed" ? "failed" : "completed",
        end_call: true,
      });
      setToast({
        msg: `Saved ✓ ${transcriptRef.current.length} turns • ${saved.transcript?.length ?? 0} chars`,
        ok: true,
      });
      setDebugLog(prev => [
        ...prev.slice(-39),
        `${new Date().toLocaleTimeString()} ← saveTranscript OK call=${saved.id.slice(0, 8)} chars=${saved.transcript?.length ?? 0}`,
      ]);
      return;
    } catch (e: any) {
      const msg = e?.message || String(e);
      console.warn("direct save failed:", msg);
      setLastSaveError(`direct: ${msg}`);
      setDebugLog(prev => [...prev.slice(-39), `${new Date().toLocaleTimeString()} ← saveTranscript FAILED: ${msg}`]);
    }

    // FALLBACK: webhook flow.
    try {
      const r = await fetch("/api/v1/webhooks/openai_realtime", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "openai_realtime",
          provider_call_id: callRef.current.provider_call_id,
          event: reason === "failed" ? "call.failed" : "call.ended",
          status: reason === "failed" ? "failed" : "completed",
          transcript: lines || null,
          summary,
        }),
      });
      const body = await r.text();
      if (r.ok) {
        setToast({ msg: `Saved via webhook fallback`, ok: true });
      } else {
        setLastSaveError(`webhook: ${r.status} ${body}`);
        setToast({ msg: `Save failed (${r.status}) — see error panel below`, ok: false });
      }
    } catch (e: any) {
      setLastSaveError(`webhook: ${e?.message || String(e)}`);
      setToast({ msg: "Save failed — backend unreachable", ok: false });
    }
  }

  function cleanup() {
    try { dcRef.current?.close(); } catch {}
    try { pcRef.current?.getSenders().forEach(s => s.track?.stop()); } catch {}
    try { pcRef.current?.close(); } catch {}
    try { micRef.current?.getTracks().forEach(t => t.stop()); } catch {}
    pcRef.current = null;
    dcRef.current = null;
    micRef.current = null;
    partialRef.current = "";
    setPartialAgent("");
  }

  async function hangup() {
    const wasLive = status === "live";
    const savedLeadId = callRef.current?.lead_id ?? null;
    const callIdAtHangup = callRef.current?.id;

    // Capture any partial agent turn that was mid-stream when the user hung up
    if (partialRef.current) {
      appendLine("agent", partialRef.current);
      partialRef.current = "";
      setPartialAgent("");
    }

    // ── Diagnostic: dump raw events to a downloadable file IF transcript
    //    didn't capture. This lets the user share the file so we can see
    //    what OpenAI actually sent and adjust the handler.
    if (wasLive && transcriptRef.current.length === 0 && rawEventsRef.current.length > 0) {
      try {
        const blob = new Blob(
          [JSON.stringify({
            call_id: callIdAtHangup,
            captured_at: new Date().toISOString(),
            event_count: rawEventsRef.current.length,
            session_sent: activeSessionConfig,
            session_accepted: acceptedSessionConfig,
            transcript_captured: transcriptRef.current,
            events: rawEventsRef.current,
          }, null, 2)],
          { type: "application/json" },
        );
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement("a"), {
          href: url,
          download: `pulsesales-debug-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.json`,
        });
        a.click();
        URL.revokeObjectURL(url);
        setDebugLog(prev => [...prev.slice(-39),
          `${new Date().toLocaleTimeString()} 📥 auto-downloaded debug dump (transcript empty)`]);
      } catch (e) {
        console.warn("debug dump failed", e);
      }
    }

    // Drain: keep the data channel open ~1.2 s so in-flight events
    // (whisper transcription.completed, response.audio_transcript.done)
    // arrive before we flush and close. This is the main reason short
    // calls show no transcript — the events arrive 500-1000 ms after
    // the user stops speaking.
    if (wasLive) {
      setStatus("saving");
      await new Promise(r => setTimeout(r, 1200));
    }

    await flushTranscriptToBackend(wasLive ? "ended" : "failed");
    cleanup();
    callRef.current = null;
    transcriptRef.current = [];
    setStatus("idle");
    if (wasLive && savedLeadId) setPostCall({ leadId: savedLeadId });
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    micRef.current?.getAudioTracks().forEach(t => { t.enabled = !next; });
  }

  // Diagnostic-only: creates a call, immediately saves a hardcoded transcript
  // to it, and reports the result. If THIS works but real calls don't save,
  // the issue is in event capture, not the save pipeline.
  async function diagnosticTestSave() {
    setLastSaveError(null);
    if (!leadId) {
      setToast({ msg: "Pick a lead first", ok: false });
      return;
    }
    try {
      // 1) Create a fresh call
      const call = await api.triggerCall(leadId, "Diagnostic test save — not a real call");
      setDebugLog(prev => [...prev.slice(-39),
        `${new Date().toLocaleTimeString()} 🧪 created test call id=${call.id.slice(0, 8)}`]);

      // 2) Hit the direct save endpoint with known data
      const saved = await api.saveTranscript(call.id, {
        transcript: "Agent: This is a diagnostic test transcript.\nUser:  If you can see this in the Calls page, the save pipeline works end-to-end.",
        summary: `Diagnostic test save at ${new Date().toISOString()}`,
        status: "completed",
        end_call: true,
      });
      setDebugLog(prev => [...prev.slice(-39),
        `${new Date().toLocaleTimeString()} 🧪 test save OK chars=${saved.transcript?.length ?? 0}`]);
      setToast({
        msg: `✅ Test save WORKED. Open /calls to see "${saved.transcript?.slice(0, 30)}..."`,
        ok: true,
      });
    } catch (e: any) {
      const msg = e?.message || String(e);
      setLastSaveError(`testSave: ${msg}`);
      setDebugLog(prev => [...prev.slice(-39),
        `${new Date().toLocaleTimeString()} 🧪 test save FAILED: ${msg}`]);
      setToast({ msg: `❌ Test save failed: ${msg}`, ok: false });
    }
  }

  async function saveNow() {
    // Manual debug-trigger save: dumps whatever the page currently has into
    // the call record without ending the call. Uses the direct DB-id endpoint
    // so it can't fail to match.
    if (!callRef.current) {
      setToast({ msg: "No active call to save", ok: false });
      return;
    }
    if (partialRef.current) {
      appendLine("agent", partialRef.current);
      partialRef.current = "";
      setPartialAgent("");
    }
    const lines = transcriptRef.current
      .map(t => (t.who === "agent" ? "Agent: " : "User:  ") + t.text)
      .join("\n");
    try {
      await api.saveTranscript(callRef.current.id, {
        transcript: lines || null,
        summary: `Mid-call snapshot. ${transcriptRef.current.length} turns so far.`,
        status: "in_progress",
        end_call: false,
      });
      setToast({ msg: `Snapshot saved (${transcriptRef.current.length} turns)`, ok: true });
    } catch (e: any) {
      setToast({ msg: `Save failed: ${e.message}`, ok: false });
    }
  }

  async function tagOutcome(trigger: string) {
    if (!postCall) return;
    try {
      // Pre-check: ask the backend which triggers are actually valid for
      // this lead right now. If our chosen trigger isn't in the list, the
      // lead's state has already moved beyond it (e.g. previously tagged
      // qualified) — show a helpful message instead of a confusing 400.
      const valid = await api.leadTriggers(postCall.leadId);
      if (!valid.includes(trigger)) {
        setLastSaveError(
          `Cannot tag "${trigger}" — this lead's workflow state doesn't allow it. ` +
          `Valid right now: ${valid.length ? valid.join(", ") : "(no transitions — already in a terminal state)"}. ` +
          `Tip: open the Leads tab to see/change the lead's current state.`,
        );
        setToast({ msg: `Tag rejected: not a valid transition`, ok: false });
        setPostCall(null);
        return;
      }
      const updated = await api.advanceLead(postCall.leadId, trigger);
      setToast({
        msg: `Lead tagged: ${trigger.replace(/_/g, " ")} → ${updated.workflow_state} ✓`,
        ok: true,
      });
    } catch (e: any) {
      setLastSaveError(`Tag failed: ${e?.message || String(e)}`);
      setToast({ msg: `Tag failed — see error panel below`, ok: false });
    }
    setPostCall(null);
  }

  return (
    <div className="space-y-6 max-w-3xl">

      <div className="space-y-1.5">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-semibold">Studio</h1>
          <span className="inline-flex items-center rounded-full bg-violet-100 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 px-2 py-0.5 text-[11px] font-medium">
            Advanced · direct OpenAI
          </span>
        </div>
        <p className="text-sm text-neutral-500">
          Full control — voice, tone, language, and turn-taking (VAD) tuning. Best on desktop.
          For the simple, phone-ready call, use{" "}
          <a href="/live-call" className="text-brand-600 hover:underline">Live call</a>.
        </p>
      </div>

      {/* Studio is browser-direct to OpenAI Realtime — the Deepgram/Cartesia/ElevenLabs
          cascades need the LiveKit server, so they can only run in Live call. */}
      <div className="rounded-ios border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-[13px]">
        <div className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
          <span>⚡</span> Studio runs <b>OpenAI Realtime</b> only
        </div>
        <p className="mt-1 text-amber-700 dark:text-amber-400/90 leading-snug">
          The browser talks straight to OpenAI, so Deepgram / Cartesia / ElevenLabs can’t run here.
          {tier !== "balanced" ? (
            <> This lead is on the <b>{TIER_BY_VALUE[tier].shortLabel}</b> tier — to actually use it (and pay less than Realtime), call from </>
          ) : (
            <> For the cheaper Deepgram / Cartesia tiers, use </>
          )}
          <a href="/live-call" className="text-brand-600 hover:underline font-medium">Live call</a>.
        </p>
      </div>

      {/* Lead + mic pickers */}
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-xs flex flex-col gap-1 min-w-64">
          <span className="text-neutral-600 dark:text-neutral-400">Lead</span>
          <select
            className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 text-sm"
            value={leadId}
            onChange={e => setLeadId(e.target.value)}
            disabled={status !== "idle"}
          >
            {leads.map(l => (
              <option key={l.id} value={l.id}>
                {l.name} — {l.company || "?"} ({l.phone})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs flex flex-col gap-1 min-w-64">
          <span className="text-neutral-600 dark:text-neutral-400">Microphone</span>
          <select
            className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 text-sm"
            value={micId}
            onChange={e => setMicId(e.target.value)}
            disabled={status !== "idle"}
          >
            {mics.length === 0 && <option value="">(no microphones detected)</option>}
            {mics.map(d => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Mic ${d.deviceId.slice(0, 6)}`}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={refreshMics}
          className="h-9 rounded border border-neutral-300 dark:border-neutral-700 px-3 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
          disabled={status !== "idle"}
        >
          Refresh devices
        </button>
        <label className="text-xs flex flex-col gap-1 min-w-52">
          <span className="text-neutral-600 dark:text-neutral-400">Voice</span>
          <select
            className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
            value={selectedVoice}
            onChange={e => setSelectedVoice(e.target.value)}
            disabled={status !== "idle"}
          >
            {VOICES.map(v => (
              <option key={v.value} value={v.value}>{v.label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs flex flex-col gap-1 min-w-52">
          <span className="text-neutral-600 dark:text-neutral-400">OpenAI model</span>
          <select
            className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
            value={selectedModel}
            onChange={e => setSelectedModel(e.target.value)}
            disabled={status !== "idle"}
            title="OpenAI Realtime model used for this call (live from the API)"
          >
            {models.length === 0 && selectedModel && <option value={selectedModel}>{selectedModel}</option>}
            {models.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Voice & behavior — tone, pace, language, opener */}
      <details className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-3" open>
        <summary className="cursor-pointer text-sm font-medium select-none">Voice & behavior</summary>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs flex flex-col gap-1">
            <span className="text-neutral-600 dark:text-neutral-400">Tone</span>
            <select
              className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
              value={tone}
              onChange={e => setTone(e.target.value)}
              disabled={status !== "idle"}
            >
              {TONES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <label className="text-xs flex flex-col gap-1">
            <span className="text-neutral-600 dark:text-neutral-400">Pace</span>
            <select
              className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
              value={speed}
              onChange={e => setSpeed(e.target.value)}
              disabled={status !== "idle"}
            >
              {SPEEDS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label className="text-xs flex flex-col gap-1">
            <span className="text-neutral-600 dark:text-neutral-400">Language</span>
            <select
              className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
              value={language}
              onChange={e => setLanguage(e.target.value)}
              disabled={status !== "idle"}
            >
              {LANGUAGES.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </label>
        </div>
        <label className="text-xs flex flex-col gap-1 mt-3">
          <span className="text-neutral-600 dark:text-neutral-400">
            Opener{" "}
            <span className="text-neutral-400">(optional — exact opening line)</span>
          </span>
          <input
            className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 text-sm"
            placeholder="Hi, this is Alex from PulseSales — got a quick minute?"
            value={opener}
            onChange={e => setOpener(e.target.value)}
            disabled={status !== "idle"}
          />
        </label>
        {/* Environment preset — the FAST way to fix "agent gets cut off by noise" */}
        <div className="mt-3 space-y-2">
          <div className="text-xs flex items-center gap-2">
            <span className="font-medium text-neutral-700 dark:text-neutral-300">Environment</span>
            <span className="text-neutral-400">— pick where you're calling from. Auto-tunes the noise sensitivity.</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {(Object.keys(ENV_PRESETS) as EnvPreset[]).map(p => {
              const cfg = ENV_PRESETS[p];
              const selected = envPreset === p;
              return (
                <button
                  key={p}
                  onClick={() => applyPreset(p)}
                  disabled={status !== "idle"}
                  className={`ios-press text-left rounded-ios px-3 py-2 border text-xs transition disabled:opacity-50 ${
                    selected
                      ? "border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 shadow-ios-sm"
                      : "border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800/60"
                  }`}
                >
                  <div className="font-medium">{cfg.label}</div>
                  <div className="text-[10px] text-neutral-500 mt-0.5 leading-snug">{cfg.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs flex flex-col gap-1">
            <span className="text-neutral-600 dark:text-neutral-400">
              Turn detection
            </span>
            <select
              className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
              value={vadMode}
              onChange={e => { setEnvPreset("custom"); setVadMode(e.target.value as "server_vad" | "semantic_vad"); }}
              disabled={status !== "idle"}
            >
              <option value="server_vad">Server VAD — pure audio/silence</option>
              <option value="semantic_vad">Semantic VAD — phrase-aware (recommended)</option>
            </select>
          </label>
          {vadMode === "semantic_vad" ? (
            <label className="text-xs flex flex-col gap-1">
              <span className="text-neutral-600 dark:text-neutral-400">
                Eagerness <span className="text-neutral-400">(how fast it takes the turn)</span>
              </span>
              <select
                className="h-9 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 px-2 text-sm"
                value={vadEagerness}
                onChange={e => { setEnvPreset("custom"); setVadEagerness(e.target.value as "low" | "medium" | "high"); }}
                disabled={status !== "idle"}
              >
                <option value="low">Low — wait, let user finish</option>
                <option value="medium">Medium — balanced</option>
                <option value="high">High — jumps in faster</option>
              </select>
            </label>
          ) : (
            <label className="text-xs flex flex-col gap-1">
              <span className="text-neutral-600 dark:text-neutral-400">
                Speech threshold <span className="font-mono text-neutral-400">{vadThreshold.toFixed(2)}</span>
              </span>
              <input
                type="range" min="0.3" max="0.9" step="0.05"
                value={vadThreshold}
                onChange={e => { setEnvPreset("custom"); setVadThreshold(parseFloat(e.target.value)); }}
                disabled={status !== "idle"}
                className="h-9 accent-brand-600"
              />
              <span className="text-[10px] text-neutral-400 -mt-1">
                Lower = picks up softer speech. Higher = ignores noise.
              </span>
            </label>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs flex flex-col gap-1">
            <span className="text-neutral-600 dark:text-neutral-400">
              Silence before commit <span className="font-mono text-neutral-400">{vadSilenceMs}ms</span>
            </span>
            <input
              type="range" min="200" max="2000" step="50"
              value={vadSilenceMs}
              onChange={e => { setEnvPreset("custom"); setVadSilenceMs(parseInt(e.target.value)); }}
              disabled={status !== "idle"}
              className="h-9 accent-brand-600"
            />
            <span className="text-[10px] text-neutral-400 -mt-1">
              How long silence must last before turn ends. Longer = less robotic cutoff.
            </span>
          </label>
          <label className="text-xs flex items-center gap-2 mt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={interruptResponse}
              onChange={e => { setEnvPreset("custom"); setInterruptResponse(e.target.checked); }}
              disabled={status !== "idle"}
              className="accent-brand-600"
            />
            <div>
              <div className="text-neutral-700 dark:text-neutral-300 font-medium">Allow interrupts</div>
              <div className="text-[10px] text-neutral-500">
                When OFF, agent finishes its turn no matter what — best for noisy rooms.
              </div>
            </div>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={echoCancel}
              onChange={e => setEchoCancel(e.target.checked)}
              disabled={status !== "idle"}
            />
            <span>Echo cancellation</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={noiseSuppress}
              onChange={e => setNoiseSuppress(e.target.checked)}
              disabled={status !== "idle"}
            />
            <span>Noise suppression</span>
          </label>
        </div>
      </details>

      <label className="text-xs flex flex-col gap-1">
        <span className="text-neutral-600 dark:text-neutral-400">
          Script hint{" "}
          <span className="text-neutral-400">(optional — extra context appended to the system prompt for this call only)</span>
        </span>
        <textarea
          rows={3}
          className="rounded border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 py-1.5 text-sm font-mono"
          placeholder={"e.g. The lead just downloaded our pricing PDF.\nIf they ask about price, quote $499/mo and offer a 14-day pilot."}
          value={scriptHint}
          onChange={e => setScriptHint(e.target.value)}
          disabled={status !== "idle"}
        />
      </label>

      {/* Diagnostic: prove the save pipeline works in isolation */}
      {status === "idle" && (
        <div className="rounded-ios-lg border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 p-3 text-xs flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-amber-800 dark:text-amber-200 mb-0.5">
              🧪 Diagnostic: test save without making a real call
            </div>
            <p className="text-amber-700/90 dark:text-amber-300/90 leading-snug">
              Creates a fake call and writes a hardcoded transcript directly. If THIS works but real calls don't save,
              the issue is in how events arrive from OpenAI — not the save pipeline.
            </p>
          </div>
          <button
            onClick={diagnosticTestSave}
            disabled={!leadId}
            className="ios-press flex-shrink-0 h-10 px-4 rounded-ios bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium disabled:opacity-50"
          >
            Run test save
          </button>
        </div>
      )}

      {/* Call controls — FaceTime-style: big primary button, secondary controls below */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        {status === "idle" ? (
          <button
            onClick={startCall}
            disabled={!leadId}
            className="ios-press h-14 sm:h-12 px-6 rounded-ios-lg bg-success-gradient text-white font-semibold text-base shadow-ios-lg disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.37 1.9.72 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.35 1.85.59 2.81.72A2 2 0 0 1 22 16.92z" />
            </svg>
            Start call
          </button>
        ) : status === "saving" ? (
          <button
            disabled
            className="h-14 sm:h-12 px-6 rounded-ios-lg bg-neutral-300 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 font-semibold text-base inline-flex items-center justify-center gap-2 cursor-wait"
          >
            <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
              <path d="M22 12a10 10 0 0 1-10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            </svg>
            Saving…
          </button>
        ) : (
          <button
            onClick={hangup}
            className="ios-press h-14 sm:h-12 px-6 rounded-ios-lg bg-danger-gradient text-white font-semibold text-base shadow-ios-lg inline-flex items-center justify-center gap-2"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 rotate-[135deg]">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.37 1.9.72 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.35 1.85.59 2.81.72A2 2 0 0 1 22 16.92z" />
            </svg>
            Hang up
          </button>
        )}

        {/* Status pill — sized up so it's readable on mobile */}
        <span className={`inline-flex items-center self-start px-3 py-1.5 rounded-full text-sm font-mono font-medium ${
          status === "live"
            ? "bg-ios-green/15 text-emerald-700 dark:text-emerald-400"
            : status === "saving"
            ? "bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400"
            : status === "idle"
            ? "bg-neutral-100 dark:bg-neutral-800 text-neutral-500"
            : "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400"
        }`}>
          {status === "live" && <span className="w-2 h-2 rounded-full bg-ios-green mr-2 animate-pulse" />}
          {status === "live" ? fmtTime(elapsed) : status}
        </span>

        {/* In-call secondary actions */}
        {status === "live" && (
          <div className="flex gap-2 sm:ml-auto flex-wrap">
            {pttMode ? (
              <button
                onMouseDown={() => setPttHeld(true)}
                onMouseUp={() => setPttHeld(false)}
                onMouseLeave={() => setPttHeld(false)}
                onTouchStart={() => setPttHeld(true)}
                onTouchEnd={() => setPttHeld(false)}
                className={`ios-press h-12 sm:h-10 px-5 rounded-ios font-semibold text-sm inline-flex items-center gap-1.5 select-none ${
                  pttHeld
                    ? "bg-success-gradient text-white shadow-ios"
                    : "bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                }`}
                title="Hold to talk — releases mic when not held"
              >
                {pttHeld ? "🎙️ Talking…" : "🎙️ Hold to talk"}
              </button>
            ) : (
              <button
                onClick={toggleMute}
                className={`ios-press h-12 sm:h-10 px-4 rounded-ios font-medium text-sm inline-flex items-center gap-1.5 ${
                  muted
                    ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
                    : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700"
                }`}
                title="Mute your microphone (the agent keeps speaking)"
              >
                {muted ? "🔇" : "🎙️"} {muted ? "Muted" : "Mute"}
              </button>
            )}
            <button
              onClick={() => setPttMode(p => !p)}
              className={`ios-press h-12 sm:h-10 px-3 rounded-ios font-medium text-xs inline-flex items-center gap-1.5 border ${
                pttMode
                  ? "border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300"
                  : "border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              }`}
              title="Push-to-talk mode: mic muted unless you hold the button. Bulletproof against interruption."
            >
              {pttMode ? "✓ PTT" : "PTT"}
            </button>
            <button
              onClick={saveNow}
              className="ios-press h-12 sm:h-10 px-4 rounded-ios font-medium text-sm bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700"
              title="Save current transcript without ending the call"
            >
              💾 Save
            </button>
          </div>
        )}
      </div>

      <audio ref={audioRef} autoPlay />

      {/* Post-call outcome tagging */}
      {postCall && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950 dark:border-amber-700 p-4 space-y-3">
          <div className="text-sm font-medium">How did the call go?</div>
          <div className="flex flex-wrap gap-2">
            {OUTCOME_OPTIONS.map(o => (
              <button
                key={o.trigger}
                onClick={() => tagOutcome(o.trigger)}
                className="h-8 rounded border border-neutral-300 dark:border-neutral-600 px-3 text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {o.label}
              </button>
            ))}
            <button
              onClick={() => setPostCall(null)}
              className="h-8 rounded px-3 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              Skip
            </button>
          </div>
          <p className="text-xs text-neutral-500">
            This advances the lead's workflow state. You can also change it later via the Advance dropdown on the Leads tab.
          </p>
        </div>
      )}

      {/* Error banner */}
      {err && (
        <div className="rounded border border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800 p-3 text-sm flex justify-between gap-2">
          <span>{err}</span>
          <button onClick={() => setErr(null)} className="text-xs opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Save error panel — sticky and big so it can't be missed */}
      {lastSaveError && (
        <div className="rounded-ios-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/60 p-4 text-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-red-700 dark:text-red-300">Last save error</span>
            <button onClick={() => setLastSaveError(null)} className="text-xs opacity-60 hover:opacity-100">✕</button>
          </div>
          <pre className="text-[11px] font-mono bg-white dark:bg-neutral-900 rounded p-2 overflow-auto max-h-32 text-red-800 dark:text-red-200">
{lastSaveError}
          </pre>
          <p className="text-[11px] text-red-700/80 dark:text-red-300/80">
            If you see "404 Not Found" on /v1/calls/.../transcript, your backend is on the OLD image — run{" "}
            <code className="font-mono">docker compose up --build -d</code> from the project root.
          </p>
        </div>
      )}

      {/* Active session config — sent vs accepted */}
      {status === "live" && activeSessionConfig && (
        <div className="rounded-ios-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-ios-green animate-pulse" />
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">Session config</span>
            <span className="ml-auto text-emerald-600 dark:text-emerald-400 font-mono text-[10px]">live · changes apply instantly</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-ios bg-white dark:bg-neutral-900 border border-emerald-200 dark:border-emerald-800 p-2">
              <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-1">Sent to OpenAI</div>
              <ConfigGrid td={activeSessionConfig.audio?.input?.turn_detection || activeSessionConfig.turn_detection} />
            </div>
            <div className={`rounded-ios border p-2 ${
              acceptedSessionConfig
                ? "bg-white dark:bg-neutral-900 border-emerald-300 dark:border-emerald-700"
                : "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700"
            }`}>
              <div className="text-[10px] uppercase tracking-wider text-neutral-500 mb-1">
                Accepted by OpenAI {acceptedSessionConfig ? "✓" : "(waiting…)"}
              </div>
              {acceptedSessionConfig ? (
                <ConfigGrid td={acceptedSessionConfig.turn_detection} />
              ) : (
                <div className="text-amber-700 dark:text-amber-300 text-[11px]">
                  No <code className="font-mono">session.updated</code> received yet. If this stays empty, the API rejected our config.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className={`rounded border p-3 text-sm ${
          toast.ok
            ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200"
            : "border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-800 text-red-800 dark:text-red-200"
        }`}>
          {toast.msg}
        </div>
      )}

      {/* Live transcript */}
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-4 min-h-32">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="text-xs uppercase text-neutral-500">Live transcript</div>
          <div className="text-xs font-mono text-neutral-400 flex flex-wrap gap-3">
            <span title="Total data-channel events received">
              events: <span className={eventCount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}>{eventCount}</span>
            </span>
            <span
              title="Times the agent's response was actually cancelled by the server (real interruption from your audio). If this stays at 0, the agent is finishing turns naturally — nothing is interrupting it."
            >
              cancelled:{" "}
              <span className={
                serverCancellations === 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-500"
              }>{serverCancellations}</span>
            </span>
            <span
              title="Heuristic: agent had spoken <500ms before user VAD fired. Often noise, not a real interrupt."
            >
              false-trips:{" "}
              <span className={falseInterruptions === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-500"}>{falseInterruptions}</span>
            </span>
            <span title="Last event type received">last: {lastEvent}</span>
          </div>
        </div>

        {transcript.length === 0 && !partialAgent && (
          <div className="text-sm text-neutral-500">
            Talk into your mic — agent and user lines will appear here in real time.
            {status === "live" && eventCount === 0 && (
              <div className="mt-2 text-rose-600 dark:text-rose-400 text-xs">
                ⚠ No events received yet — the data channel may not be open. Check the browser console.
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          {transcript.map((t, i) => (
            <div key={i} className="text-sm flex gap-2">
              <span className={`font-mono text-xs w-10 flex-shrink-0 pt-px ${
                t.who === "agent" ? "text-emerald-600" : "text-sky-600"
              }`}>
                {t.who === "agent" ? "Agent" : "User"}
              </span>
              <span>{t.text}</span>
            </div>
          ))}

          {/* Streaming partial — agent */}
          {partialAgent && (
            <div className="text-sm flex gap-2 opacity-70">
              <span className="font-mono text-xs w-10 flex-shrink-0 pt-px text-emerald-600">Agent</span>
              <span>
                {partialAgent}
                <span className="animate-pulse ml-0.5">▌</span>
              </span>
            </div>
          )}

          {/* Streaming partial — user (transcribed live as you speak) */}
          {partialUser && (
            <div className="text-sm flex gap-2 opacity-70">
              <span className="font-mono text-xs w-10 flex-shrink-0 pt-px text-sky-600">User</span>
              <span>
                {partialUser}
                <span className="animate-pulse ml-0.5">▌</span>
              </span>
            </div>
          )}
        </div>
      </div>

      <details className="text-xs text-neutral-500">
        <summary className="cursor-pointer">Troubleshooting</summary>
        <ul className="list-disc ml-5 mt-2 space-y-1">
          <li>If "Start call" is greyed out, add a lead first on the Leads tab.</li>
          <li>
            If you get a 400, set <code>VOICE_PROVIDER=openai_realtime</code> and{" "}
            <code>OPENAI_API_KEY=sk-...</code> in <code>.env</code>, then restart the backend.
          </li>
          <li>If the SDP exchange fails, verify your OpenAI key has Realtime API access.</li>
          <li>
            On Windows with no host microphone, use a phone via{" "}
            <code>cloudflared tunnel --url http://localhost:3000</code>.
          </li>
        </ul>
      </details>

      {/* Raw event log — helps debug missing transcripts */}
      <details className="text-xs text-neutral-400">
        <summary className="cursor-pointer">Raw data-channel events (last 40)</summary>
        <div className="mt-2 rounded bg-neutral-100 dark:bg-neutral-900 p-3 max-h-48 overflow-auto font-mono space-y-0.5">
          {debugLog.length === 0
            ? <div className="text-neutral-400">No events yet — start a call.</div>
            : debugLog.map((e, i) => <div key={i}>{e}</div>)
          }
        </div>
        <p className="mt-1 text-neutral-400">
          You should see <code>response.done</code> at the end of each agent turn.
          If you see no events at all, the data channel isn't opening — check browser console.
        </p>
        <button
          onClick={() => {
            const blob = new Blob(
              [JSON.stringify(rawEventsRef.current, null, 2)],
              { type: "application/json" },
            );
            const url = URL.createObjectURL(blob);
            const a = Object.assign(document.createElement("a"), {
              href: url,
              download: `pulsesales-events-${new Date().toISOString().slice(0, 19)}.json`,
            });
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="mt-3 h-8 rounded-ios border border-neutral-300 dark:border-neutral-700 px-3 text-[11px] font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          Download raw events ({rawEventsRef.current.length})
        </button>
      </details>
    </div>
  );
}

// Recursively walks an object looking for any field named `transcript`
// (or `text` on something that looks like a content part). Returns
// { text, role } pairs. Used as a defensive catch-all when OpenAI
// changes event schemas between API versions.
function findTranscriptsDeep(
  obj: any,
  contextRole: string = "",
  out: { text: string; role: string }[] = [],
): { text: string; role: string }[] {
  if (obj == null || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    for (const item of obj) findTranscriptsDeep(item, contextRole, out);
    return out;
  }
  // Pick up role hints as we descend
  const role = obj.role || contextRole;
  // Direct transcript field
  if (typeof obj.transcript === "string" && obj.transcript.trim().length > 1) {
    out.push({ text: obj.transcript, role });
  }
  // text fields ONLY if it really looks like dialog content (has type:audio/text)
  if (
    typeof obj.text === "string" && obj.text.trim().length > 1 &&
    (obj.type === "audio" || obj.type === "text" || obj.type === "input_audio")
  ) {
    out.push({ text: obj.text, role });
  }
  for (const key of Object.keys(obj)) {
    if (key === "raw" || key === "delta") continue; // skip noise
    findTranscriptsDeep(obj[key], role, out);
  }
  return out;
}

// Compact grid showing turn-detection config. Used in both "Sent" and
// "Accepted" panels so the user can compare them side-by-side and see
// whether OpenAI honored interrupt_response: false.
function ConfigGrid({ td }: { td: any }) {
  if (!td) return <div className="text-[11px] text-neutral-400">none</div>;
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-[11px] text-neutral-700 dark:text-neutral-300">
      <span className="text-neutral-500">type:</span>
      <span>{td.type}</span>
      {td.type === "server_vad" ? (
        <>
          <span className="text-neutral-500">threshold:</span>
          <span>{td.threshold}</span>
          <span className="text-neutral-500">silence:</span>
          <span>{td.silence_duration_ms}ms</span>
        </>
      ) : (
        <>
          <span className="text-neutral-500">eagerness:</span>
          <span>{td.eagerness}</span>
        </>
      )}
      <span className="text-neutral-500">interrupt:</span>
      <span className={td.interrupt_response === false ? "text-amber-600 dark:text-amber-400 font-bold" : ""}>
        {String(td.interrupt_response)}
      </span>
    </div>
  );
}
