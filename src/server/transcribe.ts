import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { looksLikeJunk } from "@/lib/recordings";

/**
 * Speech to text on Cloudflare Workers AI (binding AI in wrangler.jsonc), owner
 * 2026-12-17: "whisper as primary, deepgram as fallback".
 *
 * - Whisper Large v3 Turbo: 46.63 neurons per audio minute, so 1–2 hours a day stays
 *   inside the free 10,000 neurons/day (about 3.5 hours of audio).
 * - Deepgram Nova-3: about 10× the cost, so only when Whisper fails or returns junk.
 *   language "multi" = English + Hindi code-switching (Hinglish).
 */

type Ai = { run(model: string, input: unknown): Promise<unknown> };

const WHISPER = "@cf/openai/whisper-large-v3-turbo";
const DEEPGRAM = "@cf/deepgram/nova-3";

export type Transcript = {
  text: string;
  language: string | null;
  engine: "whisper" | "deepgram";
};

function ai(): Ai | null {
  try {
    const env = getCloudflareContext().env as unknown as { AI?: Ai };
    return env.AI ?? null;
  } catch {
    return null;
  }
}

/** Is speech-to-text available here (Cloudflare only, not plain `next dev`)? */
export function canTranscribe(): boolean {
  return ai() !== null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function whisper(model: Ai, audio: Uint8Array, prompt: string): Promise<Transcript> {
  const out = (await model.run(WHISPER, {
    audio: toBase64(audio),
    task: "transcribe",
    vad_filter: true,
    initial_prompt: prompt,
  })) as { text?: string; transcription_info?: { language?: string } };
  return {
    text: (out.text ?? "").trim(),
    language: out.transcription_info?.language ?? null,
    engine: "whisper",
  };
}

async function deepgram(model: Ai, audio: Uint8Array, mime: string): Promise<Transcript> {
  const body = new Blob([audio as BlobPart]).stream();
  const out = (await model.run(DEEPGRAM, {
    audio: { body, contentType: mime },
    language: "multi",
    smart_format: true,
    punctuate: true,
    // No keyterm: Nova-3 refuses key terms together with language "multi" (tested
    // 2026-12-17), and "multi" is what handles Hinglish.
  })) as {
    results?: { channels?: { alternatives?: { transcript?: string }[] }[] };
  };
  return {
    text: (out.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "").trim(),
    language: null,
    engine: "deepgram",
  };
}

/**
 * Transcribes one piece of audio: Whisper first; Deepgram when Whisper errors or
 * gives junk. Throws only when both fail (the piece is retried later).
 */
export async function transcribeAudio(
  audio: Uint8Array,
  mime: string,
  seconds: number,
  opts: { prompt: string; names: readonly string[] },
): Promise<Transcript> {
  const model = ai();
  if (!model) throw new Error("Speech-to-text is not available here");
  let whisperError: unknown = null;
  let first: Transcript | null = null;
  try {
    first = await whisper(model, audio, opts.prompt);
    if (!looksLikeJunk(first.text, seconds)) return first;
  } catch (error) {
    whisperError = error;
  }
  try {
    const second = await deepgram(model, audio, mime);
    if (second.text || !first) return second;
    return first.text && !first.text.startsWith("Meeting in English") ? first : second;
  } catch (error) {
    if (first && !first.text.startsWith("Meeting in English")) return first; // junk or empty, but Whisper did answer
    const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
    throw new Error(
      `Whisper: ${whisperError ? why(whisperError) : "junk"}; Deepgram: ${why(error)}`.slice(
        0,
        480,
      ),
    );
  }
}
