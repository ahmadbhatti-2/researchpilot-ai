"use client";

/**
 * Live job events over SSE.
 *
 * `EventSource` cannot send an Authorization header, so the hook first asks the API for a
 * 60-second stream token aimed only at the events URL. When the connection drops the hook fetches a
 * new token and resumes from the last event id, so no event is shown twice.
 */

import { useEffect, useRef, useState } from "react";

import { API_URL } from "@/lib/api/client";
import { researchApi } from "@/lib/api/endpoints";

export interface JobStreamEvent {
  id: number;
  type: string;
  data: Record<string, unknown>;
  receivedAt: number;
}

const EVENT_TYPES = [
  "job.created",
  "job.resumed",
  "job.cancelled",
  "job.completed",
  "job.failed",
  "plan.created",
  "search.completed",
  "search.targeted",
  "source.discovered",
  "evidence.extracted",
  "coverage.evaluated",
  "verification.completed",
  "crosscheck.completed",
  "report.generating",
  "report.validated",
  "report.persisted",
  "stream.end",
];

export function useJobStream(researchId: string, enabled: boolean) {
  const [events, setEvents] = useState<JobStreamEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!enabled || !researchId) return;

    let cancelled = false;
    let retries = 0;
    let lastId = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = async () => {
      let token: string;
      try {
        token = (await researchApi.streamToken(researchId)).token;
      } catch {
        if (!cancelled) setError("Could not open the live connection. Progress still updates by polling.");
        return;
      }
      if (cancelled) return;

      setError(null);
      const query = new URLSearchParams({ token });
      if (lastId > 0) query.set("after", String(lastId));
      const source = new EventSource(
        `${API_URL}/api/v1/research/${researchId}/events?${query.toString()}`,
      );
      sourceRef.current = source;

      const receive = (type: string) => (message: MessageEvent<string>) => {
        if (message.lastEventId) lastId = Number(message.lastEventId) || lastId;
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(message.data) as Record<string, unknown>;
        } catch {
          data = { raw: message.data };
        }
        setEvents((previous) => [
          ...previous.slice(-199),
          { id: lastId, type, data, receivedAt: Date.now() },
        ]);
      };

      for (const type of EVENT_TYPES) source.addEventListener(type, receive(type));

      source.onopen = () => {
        retries = 0;
        setConnected(true);
      };

      source.onerror = () => {
        setConnected(false);
        source.close();
        if (cancelled) return;
        if (retries >= 5) {
          setError("Live updates paused. The page still refreshes job status every few seconds.");
          return;
        }
        retries += 1;
        retryTimer = setTimeout(() => void connect(), 1200 * retries);
      };

      source.addEventListener("stream.end", () => {
        setConnected(false);
        source.close();
      });
    };

    void connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      sourceRef.current?.close();
      sourceRef.current = null;
    };
  }, [researchId, enabled]);

  return { events, connected, error };
}
