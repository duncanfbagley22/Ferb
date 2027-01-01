"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AreaCard from "@/components/AreaCard";
import {
  AREAS,
  dayFromLocalDate,
  homeTilesByArea,
  localMinutes,
  quickUpdateCounts,
  type Now,
} from "@/lib/ferb";
import { loadFerbData, type FerbData } from "@/lib/ferb/queries";

function nowFrom(date: Date): Now {
  return {
    today: dayFromLocalDate(date),
    minutes: localMinutes(date),
    ms: date.getTime(),
  };
}

export default function Home() {
  const [data, setData] = useState<FerbData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Redrawn every minute so show-from times and midnight are picked up while Home stays open.
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    loadFerbData()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const tilesByArea = useMemo(
    () => (data ? homeTilesByArea(data, nowFrom(clock)) : null),
    [data, clock],
  );
  const counts = useMemo(
    () => (data ? quickUpdateCounts(data, nowFrom(clock)) : null),
    [data, clock],
  );
  const hasTargets =
    tilesByArea != null && AREAS.some((a) => tilesByArea[a].length > 0);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 p-4">
      <h1 className="text-2xl font-semibold">Home</h1>

      {error && <p className="text-red-600">Couldn’t load your data: {error}</p>}
      {!data && !error && <p className="text-zinc-500">Loading…</p>}

      {tilesByArea && (
        <>
          <div className="grid grid-cols-2 gap-4">
            {AREAS.map((area) => (
              <AreaCard key={area} area={area} tiles={tilesByArea[area]} />
            ))}
          </div>

          {!hasTargets && (
            <p className="text-center text-sm text-zinc-500">
              No active targets yet. Open an area and tap “+ Item” to add one.
            </p>
          )}

          <Link
            href="/quick"
            className="flex items-center justify-between rounded-2xl bg-zinc-500/15 p-4"
          >
            <div>
              <p className="font-semibold">Today’s focus</p>
              <p className="text-sm text-zinc-500">
                {counts && counts.waiting > 0
                  ? `${counts.waiting} to log`
                  : "Nothing waiting. Tap to review."}
              </p>
            </div>
            <span aria-hidden className="text-zinc-500">
              ›
            </span>
          </Link>
        </>
      )}
    </main>
  );
}
