"use client";

/**
 * LiveKitCall — the new (June 2026) browser voice client.
 *
 * Replaces the hand-rolled OpenAI WebRTC path. It connects to a LiveKit room
 * where the `sales-agent` worker is already waiting, publishes the mic, plays
 * the agent's audio, and renders the live transcript that the worker streams on
 * the `lk.transcription` text topic. No manual data channels, no closure-capture
 * bugs, no mic-gating hacks — turn-taking and interruption are handled by the
 * LiveKit Agents framework on the server side.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
  type RemoteTrackPublication,
  type RemoteParticipant,
} from "livekit-client";
import { api, type Lead } from "@/lib/api";

type Line = { id: string; role: "user" | "agent"; text: string; final: boolean };
type Phase = "idle" | "connecting" | "live" | "ended" | "error";

export function LiveKitCall({
  lead,
  scriptHint,
  voice,
  tier,
}: {
  lead: Lead;
  scriptHint?: string;
  voice?: string;
  tier?: string;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [callId, setCallId] = useState<string | null>(null);

  const roomRef = useRef<Room | null>(null);
  const audioElsRef = useRef<HTMLMediaElement[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Keep the transcript scrolled to the newest line.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [lines]);

  const upsertLine = useCallback((id: string, role: "user" | "agent", text: string, final: boolean) => {
    setLines((prev) => {
      const i = prev.findIndex((l) => l.id === id);
      if (i === -1) return [...prev, { id, role, text, final }];
      const next = [...prev];
      next[i] = { ...next[i], text, final };
      return next;
    });
  }, []);

  const cleanup = useCallback(() => {
    audioElsRef.current.forEach((el) => el.remove());
    audioElsRef.current = [];
    const room = roomRef.current;
    roomRef.current = null;
    if (room) room.disconnect().catch(() => {});
  }, []);

  useEffect(() => cleanup, [cleanup]);

  async function start() {
    setError(null);
    setLines([]);
    setPhase("connecting");
    try {
      const sess = await api.startLiveKitSession(lead.id, scriptHint, voice, tier);
      setCallId(sess.call_id);

      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;

      // Play the agent's audio.
      room.on(
        RoomEvent.TrackSubscribed,
        (track: RemoteTrack, _pub: RemoteTrackPublication, _p: RemoteParticipant) => {
          if (track.kind === Track.Kind.Audio) {
            const el = track.attach();
            el.autoplay = true;
            (el as HTMLAudioElement).play?.().catch(() => {});
            document.body.appendChild(el);
            audioElsRef.current.push(el);
          }
        },
      );

      room.on(RoomEvent.Disconnected, () => {
        setPhase((p) => (p === "live" || p === "connecting" ? "ended" : p));
      });

      // Live transcript. Each incoming stream carries a segment id and the
      // identity of who is being transcribed (browser user vs the agent).
      room.registerTextStreamHandler("lk.transcription", async (reader, info) => {
        try {
          const attrs = (reader.info.attributes || {}) as Record<string, string>;
          const segId =
            attrs["lk.segment_id"] || reader.info.id || `${Date.now()}-${Math.random()}`;
          const final = attrs["lk.transcription_final"] === "true";
          const identity = info?.identity || "";
          const role: "user" | "agent" = identity.startsWith("user-") ? "user" : "agent";
          const text = await reader.readAll();
          if (text && text.trim()) upsertLine(segId, role, text.trim(), final);
        } catch {
          /* ignore malformed stream */
        }
      });

      await room.connect(sess.url, sess.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      setMuted(false);
      setPhase("live");
    } catch (e: any) {
      setError(e?.message || String(e));
      setPhase("error");
      cleanup();
    }
  }

  async function toggleMute() {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    await room.localParticipant.setMicrophoneEnabled(!next);
    setMuted(next);
  }

  async function hangUp() {
    setPhase("ended");
    cleanup();
  }

  const live = phase === "live";
  const connecting = phase === "connecting";

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {phase === "idle" || phase === "ended" || phase === "error" ? (
          <button
            onClick={start}
            className="ios-press rounded-ios bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 text-[15px] font-medium shadow-ios"
          >
            {phase === "ended" ? "Call again" : "Start call"}
          </button>
        ) : (
          <button
            onClick={hangUp}
            className="ios-press rounded-ios bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 text-[15px] font-medium shadow-ios"
          >
            End call
          </button>
        )}

        {live && (
          <button
            onClick={toggleMute}
            className={`ios-press rounded-ios px-4 py-2.5 text-[15px] font-medium border ${
              muted
                ? "bg-amber-100 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300"
                : "bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800"
            }`}
          >
            {muted ? "🔇 Unmute" : "🎙️ Mute"}
          </button>
        )}

        <StatusPill phase={phase} />
      </div>

      {error && (
        <div className="rounded-ios border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-[13px] text-red-700 dark:text-red-300">
          {error}
          <div className="mt-1 opacity-70">
            Make sure the voice stack is running: <code>docker compose --profile voice up --build</code>{" "}
            and <code>VOICE_PROVIDER=livekit</code>.
          </div>
        </div>
      )}

      {/* Live transcript */}
      <div
        ref={scrollRef}
        className="h-80 overflow-y-auto rounded-ios border border-neutral-200/70 dark:border-neutral-800 bg-white/60 dark:bg-neutral-950/40 p-4 space-y-2"
      >
        {lines.length === 0 ? (
          <div className="h-full grid place-items-center text-[13px] text-neutral-400">
            {connecting ? "Connecting to the agent…" : "Transcript will appear here."}
          </div>
        ) : (
          lines.map((l) => (
            <div key={l.id} className={l.role === "user" ? "text-right" : "text-left"}>
              <span
                className={`inline-block max-w-[85%] rounded-2xl px-3 py-2 text-[14px] ${
                  l.role === "user"
                    ? "bg-brand-600 text-white"
                    : "bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100"
                } ${l.final ? "" : "opacity-70"}`}
              >
                {l.text}
                {!l.final && <span className="ml-1 animate-pulse">▍</span>}
              </span>
            </div>
          ))
        )}
      </div>

      {phase === "ended" && callId && (
        <div className="text-[13px] text-neutral-500">
          Call ended. Transcript + outcome saved to{" "}
          <a className="text-brand-600 hover:underline" href="/calls">
            Calls
          </a>
          .
        </div>
      )}
    </div>
  );
}

function StatusPill({ phase }: { phase: Phase }) {
  const map: Record<Phase, { label: string; cls: string }> = {
    idle: { label: "Ready", cls: "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300" },
    connecting: { label: "Connecting…", cls: "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300" },
    live: { label: "● Live", cls: "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300" },
    ended: { label: "Ended", cls: "bg-neutral-100 dark:bg-neutral-800 text-neutral-500" },
    error: { label: "Error", cls: "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300" },
  };
  const { label, cls } = map[phase];
  return <span className={`rounded-full px-3 py-1 text-[12px] font-medium ${cls}`}>{label}</span>;
}
