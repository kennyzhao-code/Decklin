/**
 * Transcript sources. One interface, two backends:
 *   deepgram  — streaming over a WebSocket, speaker labels, works on any network.
 *   webspeech — Chrome's built-in recognition. Free, no key, no speaker labels,
 *               and it fails with "network" when Google's endpoint is unreachable.
 *
 * Both emit only final sentences. Interim text is noise for notes.
 */
import type { TranscriptBackend } from "./types";

export interface FinalTranscript {
  text: string;
  speaker: number | null;
}

export interface TranscriberEvents {
  onFinal: (t: FinalTranscript) => void;
  onStatus: (status: TranscriberStatus) => void;
  onError: (message: string) => void;
}

export type TranscriberStatus = "idle" | "connecting" | "listening" | "stopped" | "failed";

export interface Transcriber {
  readonly backend: TranscriptBackend;
  start: () => Promise<void>;
  stop: () => void;
}

export interface TranscriberOptions {
  /**
   * Recognition hints: deck titles, asset names, product nouns. Set once when
   * the socket opens — changing them mid-session would mean reconnecting and
   * losing audio, so they cover the whole deck, not the current slide.
   */
  keyterms?: string[];
}

/** Deepgram streaming. The browser never sees the real API key — only a 5-minute JWT. */
class DeepgramTranscriber implements Transcriber {
  readonly backend = "deepgram" as const;
  private socket: WebSocket | null = null;
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(
    private readonly events: TranscriberEvents,
    private readonly options: TranscriberOptions = {},
  ) {}

  async start(): Promise<void> {
    this.stopped = false;
    this.events.onStatus("connecting");

    const res = await fetch("/api/deepgram-token", { method: "POST" });
    if (!res.ok) throw new Error(`Deepgram token request failed: ${await res.text()}`);
    const { access_token } = (await res.json()) as { access_token: string };

    // Browser DSP, not Deepgram's: suppress keyboard noise and room echo at the source.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    // stop() may have run while we waited for the token or the mic: release it, or the mic stays on.
    if (this.stopped) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      return;
    }

    const params = new URLSearchParams({
      model: "nova-3",
      language: "en-US",
      smart_format: "true",
      punctuate: "true",
      diarize: "true",
      interim_results: "false",
      // A presenter pauses mid-sentence for effect. Short endpointing chops those
      // pauses into separate fragments, which reads as broken transcription.
      endpointing: "1200",
      numerals: "true",
      filler_words: "false",
    });
    // nova-3 takes up to 100 keyterms; repeating a term does not boost it further.
    for (const term of (this.options.keyterms ?? []).slice(0, 100)) params.append("keyterm", term);
    // Browsers cannot set an Authorization header on a WebSocket; Deepgram accepts
    // the token as a subprotocol instead.
    const socket = new WebSocket(
      `wss://api.deepgram.com/v1/listen?${params}`,
      ["bearer", access_token],
    );
    this.socket = socket;
    // A network that silently drops the connection would leave us "connecting" (and the wake word
    // deaf) until the browser gives up: fail after 6 s so Present falls back to Chrome speech.
    setTimeout(() => {
      if (socket.readyState === WebSocket.CONNECTING) socket.close();
    }, 6000);

    socket.onopen = () => {
      if (this.stopped) return socket.close();
      const recorder = new MediaRecorder(this.stream!, { mimeType: pickMimeType() });
      this.recorder = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0 && socket.readyState === WebSocket.OPEN) socket.send(e.data);
      };
      recorder.start(250);
      // Deepgram closes an idle socket after 10s of no audio; a silent room still
      // sends frames, but KeepAlive makes long pauses safe.
      this.keepAlive = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "KeepAlive" }));
      }, 8000);
      this.events.onStatus("listening");
    };

    socket.onmessage = (event) => {
      let msg: DeepgramMessage;
      try {
        msg = JSON.parse(event.data as string) as DeepgramMessage;
      } catch {
        return;
      }
      if (msg.type !== "Results" || !msg.is_final) return;
      const alt = msg.channel?.alternatives?.[0];
      const text = alt?.transcript?.trim();
      if (!text) return;
      this.events.onFinal({ text, speaker: alt?.words?.[0]?.speaker ?? null });
    };

    socket.onerror = () => this.events.onError("Deepgram socket error");
    socket.onclose = () => {
      if (!this.stopped) this.events.onStatus("failed");
    };
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.keepAlive ?? undefined);
    this.keepAlive = null;
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    this.recorder = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    // Billing is on connection time, not audio sent: always close the socket.
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: "CloseStream" }));
    }
    this.socket?.close();
    this.socket = null;
    this.events.onStatus("stopped");
  }
}

interface DeepgramMessage {
  type?: string;
  is_final?: boolean;
  channel?: { alternatives?: { transcript?: string; words?: { speaker?: number }[] }[] };
}

function pickMimeType(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Chrome's built-in recognition. Restarts itself: it stops on every silence. */
class WebSpeechTranscriber implements Transcriber {
  readonly backend = "webspeech" as const;
  private recognition: SpeechRecognitionLike | null = null;
  private stopped = false;
  private fatal = false; // mic blocked: restarting can never work
  private errors = 0; // consecutive sessions that ended in an error: back off restarts

  constructor(private readonly events: TranscriberEvents) {}

  async start(): Promise<void> {
    const speechWindow: SpeechCapableWindow = window;
    const Ctor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Ctor) throw new Error("This browser has no speech recognition. Use Chrome, or set a Deepgram key.");

    this.stopped = false;
    this.events.onStatus("connecting");

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.onstart = () => this.events.onStatus("listening");
    rec.onresult = (event) => {
      this.errors = 0;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (!result.isFinal) continue;
        const text = result[0].transcript.trim();
        if (text) this.events.onFinal({ text, speaker: null });
      }
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.events.onError(`Speech recognition: ${e.error}`);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") this.fatal = true;
      else this.errors += 1;
    };
    rec.onend = () => {
      if (this.stopped) return this.events.onStatus("stopped");
      if (this.fatal) return this.events.onStatus("failed");
      // Chrome ends the session on silence; restart so the room stays covered.
      const again = () => {
        if (this.stopped) return;
        try {
          rec.start();
        } catch {
          this.events.onStatus("failed");
        }
      };
      // At once normally (timers are throttled in a hidden page); backed off after errors.
      if (this.errors === 0) again();
      else setTimeout(again, Math.min(250 * 2 ** this.errors, 8000));
    };
    this.recognition = rec;
    rec.start();
  }

  stop(): void {
    this.stopped = true;
    this.recognition?.stop();
    this.recognition = null;
    this.events.onStatus("stopped");
  }
}

export function createTranscriber(
  backend: TranscriptBackend,
  events: TranscriberEvents,
  options: TranscriberOptions = {},
): Transcriber {
  // Chrome's recognition takes no hints; keyterms apply to Deepgram only.
  return backend === "deepgram" ? new DeepgramTranscriber(events, options) : new WebSpeechTranscriber(events);
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** Chrome exposes recognition under a prefix; neither name is in lib.dom. */
interface SpeechCapableWindow extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
