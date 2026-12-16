import { completeChapter, parseCampaignProgress } from '../core/campaign.ts';
import type { CampaignChapterId, CampaignProgress } from '../core/campaign.ts';

const STORAGE_KEY = 'catan-campaign-v1';

/** The campaign is kept on this device, like the record and the medals. */
export function readCampaignProgress(): CampaignProgress {
  try {
    return parseCampaignProgress(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return {};
  }
}

export function writeCampaignProgress(progress: CampaignProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage restriction
  }
}

export function recordChapterWin(id: CampaignChapterId): void {
  writeCampaignProgress(completeChapter(readCampaignProgress(), id, Date.now()));
}
