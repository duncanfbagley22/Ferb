"use client";

import { useCallback, useEffect, useState } from "react";
import { loadFerbData, type FerbData } from "./queries";

/** Loads all Ferb data and lets a screen reload it after saving something. */
export function useFerbData() {
  const [data, setData] = useState<FerbData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await loadFerbData());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}
