import WebSocket from "ws";
import { randomUUID, createHash } from "crypto";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const WSS_URL =
  "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const AUDIO_DELIM = "Path:audio\r\n";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function generateSecMsGec(): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const ticks = nowSeconds + 11644473600; // epoch offset: Windows FILETIME
  const rounded = ticks - (ticks % 300); // round down to 5-minute window
  const windowsTicks = rounded * 10000000; // convert to 100-nanosecond ticks
  return createHash("sha256")
    .update(`${windowsTicks}${TRUSTED_CLIENT_TOKEN}`)
    .digest("hex")
    .toUpperCase();
}

function buildWssUrl(): string {
  const connectionId = randomUUID().replace(/-/g, "").toUpperCase();
  const secMsGec = generateSecMsGec();
  return (
    `${WSS_URL}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
    `&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=1-143.0.3650.96` +
    `&ConnectionId=${connectionId}`
  );
}

export function azureTtsAvailable(): boolean {
  return true;
}

/**
 * Microsoft neural voices. With AZURE_TTS_KEY + AZURE_TTS_REGION (Azure Speech,
 * free F0 tier: 500K chars/month) the official API is used; otherwise the
 * unofficial Edge "Read aloud" endpoint, which Microsoft can block at any time.
 */
export async function fetchAzureTtsMp3(text: string, voice: string): Promise<Buffer> {
  const key = process.env.AZURE_TTS_KEY?.trim();
  const region = process.env.AZURE_TTS_REGION?.trim();
  if (key && region) {
    try {
      return await fetchOfficialAzureTtsMp3(text, voice, key, region);
    } catch (e) {
      console.warn("[azure-tts] official API failed, trying Edge:", e instanceof Error ? e.message : e);
    }
  }
  return fetchEdgeTtsMp3(text, voice);
}

async function fetchOfficialAzureTtsMp3(
  text: string,
  voice: string,
  key: string,
  region: string,
): Promise<Buffer> {
  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">` +
    `<voice name="${voice}">${escapeXml(text)}</voice></speak>`;
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
      "User-Agent": "ken-workspace",
    },
    body: ssml,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Azure TTS HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function fetchEdgeTtsMp3(text: string, voice: string): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const ws = new WebSocket(buildWssUrl(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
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
      const reqId = randomUUID().replace(/-/g, "").toUpperCase();

      ws.send(
        `Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":false,"wordBoundaryEnabled":false},"outputFormat":"audio-24khz-96kbitrate-mono-mp3"}}}}`,
      );

      const ssml =
        `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">` +
        `<voice name="${voice}">${escapeXml(text)}</voice></speak>`;

      ws.send(
        `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\n` +
          `X-Timestamp:${ts}\r\nPath:ssml\r\n\r\n${ssml}`,
      );
    });

    ws.on("message", (data: Buffer | string) => {
      // Normalise to string for header inspection
      const text = Buffer.isBuffer(data) ? data.toString("latin1") : data;

      if (text.includes("Path:turn.end")) {
        finish();
        return;
      }

      if (Buffer.isBuffer(data) && text.includes("Path:audio")) {
        // Audio frame: everything after "Path:audio\r\n" is MP3 data
        const delimIdx = data.indexOf(AUDIO_DELIM);
        if (delimIdx !== -1) {
          const chunk = data.subarray(delimIdx + AUDIO_DELIM.length);
          if (chunk.length > 0) audioChunks.push(chunk);
        }
      }
    });

    ws.on("error", (err) => finish(err));
    ws.on("close", () => finish());

    setTimeout(() => finish(new Error("Edge TTS timeout")), 25_000);
  });
}
