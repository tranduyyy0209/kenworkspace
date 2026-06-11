import { useEffect, useRef, useState } from "react";
import { useChat, useLocalParticipant } from "@livekit/components-react";
import { playBeep } from "@/lib/beep";

async function playChatPing(): Promise<void> {
  await playBeep(880, 100, 0.07);
  await new Promise((r) => setTimeout(r, 80));
  await playBeep(1175, 140, 0.05);
}

/** Unread count + ping when remote messages arrive while chat is not visible. */
export function useWatchPartyChatAlerts(chatVisible: boolean): number {
  const { chatMessages } = useChat();
  const { localParticipant } = useLocalParticipant();
  const [unreadCount, setUnreadCount] = useState(0);
  const prevLenRef = useRef(0);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (chatVisible) {
      setUnreadCount(0);
    }
  }, [chatVisible]);

  useEffect(() => {
    const len = chatMessages.length;
    const localId = localParticipant.identity;

    if (!initializedRef.current) {
      initializedRef.current = true;
      prevLenRef.current = len;
      return;
    }

    if (len <= prevLenRef.current) {
      prevLenRef.current = len;
      return;
    }

    const newMessages = chatMessages.slice(prevLenRef.current);
    prevLenRef.current = len;

    const incoming = newMessages.filter((m) => m.from?.identity !== localId);
    if (incoming.length === 0) return;

    if (!chatVisible) {
      setUnreadCount((c) => c + incoming.length);
      void playChatPing();
    }
  }, [chatMessages, chatVisible, localParticipant.identity]);

  return unreadCount;
}
