"use client";

import { useEffect, useState } from "react";
import { getMidnightUrgency, type MidnightUrgency } from "@/lib/daily-midnight-urgency";

export function useMidnightUrgency(tickMs = 30_000): MidnightUrgency {
  const [urgency, setUrgency] = useState(() => getMidnightUrgency());

  useEffect(() => {
    const tick = () => setUrgency(getMidnightUrgency());
    tick();
    const id = setInterval(tick, tickMs);
    return () => clearInterval(id);
  }, [tickMs]);

  return urgency;
}
