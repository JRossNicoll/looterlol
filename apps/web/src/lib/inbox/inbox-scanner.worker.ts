/// <reference lib="webworker" />

import { decryptInboxAnnouncement } from "./crypto";
import type { InboxAnnouncement } from "./types";

interface ScanRequest {
  announcements: InboxAnnouncement[];
  keys: { keyVersion: number; privateKey: Uint8Array }[];
  genesisHash: string;
  programId: string;
}

self.onmessage = (event: MessageEvent<ScanRequest>) => {
  const matches: { announcementId: string; payload: unknown }[] = [];
  for (const announcement of event.data.announcements) {
    const candidates = event.data.keys.filter((key) => key.keyVersion === announcement.keyVersion);
    for (const key of candidates) {
      const payload = decryptInboxAnnouncement(
        announcement,
        key.privateKey,
        event.data.genesisHash,
        event.data.programId,
      );
      if (payload) {
        matches.push({ announcementId: announcement.id, payload });
        break;
      }
    }
  }
  self.postMessage({ matches });
};

export {};
