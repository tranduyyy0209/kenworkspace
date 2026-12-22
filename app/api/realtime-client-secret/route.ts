import { NextRequest, NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { isValidOpenAiTtsVoice } from "@/lib/tts-voice-preference";

async function createRealtimeEphemeralKey(voiceParam: string | null) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
        return NextResponse.json(
            { error: "OPENAI_API_KEY not configured on server" },
            { status: 500 },
        );
    }
    const client = createOpenAI({ apiKey });
    const tools =
        process.env.HOME_ASSISTANT_MCP_ENDPOINT && process.env.HOME_ASSISTANT_TOKEN
            ? [
                  {
                      type: "mcp" as const,
                      server_label: "HomeAssistant",
                      server_url: process.env.HOME_ASSISTANT_MCP_ENDPOINT,
                      authorization: process.env.HOME_ASSISTANT_TOKEN,
                      require_approval: "never" as const,
                  },
              ]
            : [];
    const response = await client.realtime.clientSecrets.create({
        session: {
            type: "realtime",
            model: "gpt-realtime",
            audio: {
                output: {
                    voice:
                        voiceParam && isValidOpenAiTtsVoice(voiceParam)
                            ? voiceParam
                            : "shimmer",
                },
            },
            instructions:
                "You are a friendly English tutor. Speak naturally, encouragingly, and stay in English.",
            tools,
        },
    });
    const ek = response.value?.trim();
    if (!ek) {
        return NextResponse.json(
            { error: "OpenAI returned an empty realtime client secret" },
            { status: 502 },
        );
    }
    return NextResponse.json({ apiKey: ek });
}

export async function GET(req: NextRequest) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
    try {
        const voice = req.nextUrl.searchParams.get("voice");
        return await createRealtimeEphemeralKey(voice);
    } catch (e) {
        console.error("realtime-client-secret", e);
        const message =
            e instanceof Error ? e.message : "Failed to create realtime session";
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    return GET(req);
}
