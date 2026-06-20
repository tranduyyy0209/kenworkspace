"use client";

import { useEffect, useRef } from "react";

/** Keep a ref aligned with the latest value without updating during render. */
export function useSyncedRef<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}
