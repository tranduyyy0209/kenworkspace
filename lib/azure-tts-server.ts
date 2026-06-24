import WebSocket from "ws";
import { randomUUID } from "crypto";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function azureTtsAvailable(): boolean {
  return true;
}

/** Microsoft Edge TTS — same neural voice backend as Azure, no API key required. */
export async function fetchAzureTtsMp3(
  text: string,
  voice: string,
): Promise<Buffer> {
  const connectionId = randomUUID().replace(/-/g, "").toUpperCase();
  const url =
    `wss://speech.platform.bing.com/consumer/speech/synthesize/realtimeaudio` +
    `?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4&ConnectionId=${connectionId}`;

  return new Promise<Buffer>((resolve, reject) => {
    const ws = new WebSocket(url, {
      headers: {
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        "Accept-Language": "en-US,en;q=0.9",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0",
      },
    });

    const audioChunks: Buffer[] = [];
    let done = false;

    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      ws.terminate();
      if (err) return reject(err);
      if (!audioChunks.length) return reject(new Error("Edge TTS: no audio received"));
      resolve(Buffer.concat(audioChunks));
    };

    ws.on("open", () => {
      const ts = new Date().toISOString();

      // 1. Speech config
      ws.send(
        `X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":false,"wordBoundaryEnabled":false},"outputFormat":"audio-24khz-96kbitrate-mono-mp3"}}}}`,
      );

      // 2. SSML — no <prosody> wrapper; let the neural voice use its natural intonation
      const reqId = randomUUID().replace(/-/g, "").toUpperCase();
      const ssml =
        `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">` +
        `<voice name="${voice}">${escapeXml(text)}</voice></speak>`;

      ws.send(
        `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\n` +
          `X-Timestamp:${ts}\r\nPath:ssml\r\n\r\n${ssml}`,
      );
    });

    ws.on("message", (data: Buffer | string) => {
      if (typeof data === "string") {
        if (data.includes("Path:turn.end")) finish();
        return;
      }
      // Binary frame layout: [uint16-BE header-length][header bytes][audio bytes]
      if (data.length < 2) return;
      const headerLen = data.readUInt16BE(0);
      const audioStart = 2 + headerLen;
      if (audioStart >= data.length) return;
      const header = data.subarray(2, audioStart).toString();
      if (header.includes("Path:audio")) {
        audioChunks.push(data.subarray(audioStart));
      }
    });

    ws.on("error", (err) => finish(err));
    ws.on("close", () => finish());

    setTimeout(() => finish(new Error("Edge TTS timeout")), 25_000);
  });
}
