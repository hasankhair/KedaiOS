"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* Minimal Web Speech API typings (not yet in lib.dom for all browsers). */
interface SpeechAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechResult {
  isFinal: boolean;
  0: SpeechAlternative;
  length: number;
}
interface SpeechResultEvent extends Event {
  resultIndex: number;
  results: { length: number; [i: number]: SpeechResult };
}
interface SpeechErrorEvent extends Event {
  error: string;
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone permission was denied. Allow microphone access in your browser settings, or type the transcript below.",
  "service-not-allowed": "Speech recognition is blocked in this browser. Type the transcript below instead.",
  "no-speech": "No speech was detected. Try again closer to the microphone.",
  "audio-capture": "No microphone was found. Connect one or type the transcript below.",
  network: "Speech recognition needs an internet connection in this browser (it uses the browser vendor's service).",
  "language-not-supported": "This language is not supported by your browser's speech recognition.",
};

/**
 * Live transcription with the browser's Web Speech API. Returns `supported: false` when unavailable;
 * the caller must then let the user type instead (we never pretend to transcribe).
 */
export function useSpeechRecognition() {
  const [supported] = useState(() => getCtor() !== null);
  const [listening, setListening] = useState(false);
  const [finalText, setFinalText] = useState("");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);

  useEffect(() => () => recRef.current?.abort(), []);

  const start = useCallback(
    async (lang: string) => {
      const Ctor = getCtor();
      if (!Ctor) return;
      setError(null);
      setInterim("");
      // Ask for microphone permission explicitly so we can report a clear error.
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
        }
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        setError(name === "NotFoundError" ? ERRORS["audio-capture"] : ERRORS["not-allowed"]);
        return;
      }
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let fin = "";
        let int = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) fin += r[0].transcript;
          else int += r[0].transcript;
        }
        if (fin) setFinalText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}${fin.trim()}`);
        setInterim(int);
      };
      rec.onerror = (e) => {
        if (e.error !== "aborted") setError(ERRORS[e.error] ?? `Speech recognition error: ${e.error}`);
      };
      rec.onend = () => {
        setListening(false);
        setInterim("");
      };
      recRef.current = rec;
      try {
        rec.start();
        setListening(true);
      } catch {
        setError("Could not start speech recognition. Try again.");
      }
    },
    [],
  );

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  return { supported, listening, finalText, setFinalText, interim, error, start, stop };
}
