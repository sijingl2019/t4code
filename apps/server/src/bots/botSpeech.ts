import { BotError } from "@t3tools/contracts/bots";
import * as Effect from "effect/Effect";

import * as Semaphore from "effect/Semaphore";
import { SpeechModelStore } from "../speech/SpeechModelStore.ts";

const revision = "c2e03f26442ab2e4b9e14c3919a85eede2f86d84";
const asset = (path: string, size: number, sha256: string) => ({
  id: "dkaraush/tinyasr-" + path.split("/")[1],
  revision,
  filename: "tinyasr-" + path.split("/")[1],
  url: "https://raw.githubusercontent.com/dkaraush/tinyasr/" + revision + "/" + path,
  size,
  sha256,
});
export const botFiles = [
  asset(
    "web/tinyasr.wasm",
    885977,
    "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7",
  ),
  asset(
    "models/silero_vad.onnx.gz",
    1936861,
    "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
  ),
  asset(
    "models/tinylid.bin.gz",
    3878012,
    "3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79",
  ),
  asset(
    "models/zh.tzf.gz",
    37248441,
    "5c381dab6ed388ac485c957835e3fe0d67edaebf00c98163b0666dabab478eea",
  ),
  asset(
    "models/en-ru-uk.tzf.gz",
    33400935,
    "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53",
  ),
] as const;
export const botModel = {
  id: "TelegramMessenger/TinyASR",
  name: "TinyASR",
  description: "Bot voice messages",
  languages: ["zh", "en", "ru", "uk"],
  size: botFiles.reduce((total, file) => total + file.size, 0),
  accuracy: 0,
  speed: 0,
  recommended: false,
  supportsStreaming: false,
  supportsLanguageDetection: true,
  supportsTranslation: false,
};
export const botReady = (store: SpeechModelStore["Service"]) =>
  Effect.forEach(botFiles, (file) => store.isReady(file)).pipe(
    Effect.map((results) => results.every(Boolean)),
  );

export const makeBotTranscriber = Effect.gen(function* () {
  const store = yield* SpeechModelStore;

  const permit = yield* Semaphore.make(1);
  const fail = () => new BotError({ message: "TinyASR transcription failed" });
  const transcribe = Effect.fn("BotSpeech.transcribe")(function* (pcm: Float32Array) {
    const paths = new Map<string, string>();
    for (const file of botFiles) {
      const path = yield* store.installedPath(file);
      if (!path) return yield* fail();
      paths.set(file.filename.slice("tinyasr-".length), path);
    }
    return yield* Effect.tryPromise({
      try: async (signal) => {
        const fs = await import("node:fs/promises");
        const { createWorkerRecognizer } = await import("tinyasr-js/worker");
        // The SDK otherwise fetches missing or invalid language packs during inference.
        const recognizer = await createWorkerRecognizer({
          baseURL: "file:///tinyasr-offline",
          cache: {
            async get(key) {
              const path = paths.get(key.slice(key.indexOf("-") + 1));
              if (!path) throw fail();
              return fs.readFile(path);
            },
            async set() {
              throw fail();
            },
          },
          signal,
        });
        try {
          return (await recognizer.transcribe(pcm)).text;
        } finally {
          recognizer.dispose();
        }
      },
      catch: fail,
    });
  }, permit.withPermits(1));
  return { ready: botReady(store), transcribe };
});
