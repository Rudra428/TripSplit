import type { Request, Response } from 'express';

const tripClients = new Map<string, Set<Response>>();

export function subscribeTripEvents(tripId: string, req: Request, res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ tripId })}\n\n`);

  let clients = tripClients.get(tripId);
  if (!clients) {
    clients = new Set<Response>();
    tripClients.set(tripId, clients);
  }
  clients.add(res);

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = tripClients.get(tripId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        tripClients.delete(tripId);
      }
    }
  });
}

export function broadcastTripUpdate(
  tripId: string,
  eventType: string,
  version: number
): void {
  const clients = tripClients.get(tripId);
  if (!clients || clients.size === 0) return;

  const payload = JSON.stringify({
    tripId,
    eventType,
    version,
    timestamp: new Date().toISOString(),
  });

  for (const res of clients) {
    try {
      res.write(`event: trip_update\ndata: ${payload}\n\n`);
    } catch {
      clients.delete(res);
    }
  }
}
