import { Component, lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { getT } from '../i18n/index.ts';

/** Secondary panels: downloaded after the first paint instead of with the main bundle. */
const loadGuide = () => import('./menu/HowToPlayModal.tsx');
const loadMedals = () => import('./menu/MedalsModal.tsx');
const loadLog = () => import('./hud/VoyageLog.tsx');
const loadVictory = () => import('./hud/VictoryModal.tsx');
const loadCampaign = () => import('./menu/CampaignModal.tsx');
const loadAmbience = () => import('./hud/AmbienceSheet.tsx');

export const HowToPlayModal = lazy(() => loadGuide().then((m) => ({ default: m.HowToPlayModal })));
export const MedalsModal = lazy(() => loadMedals().then((m) => ({ default: m.MedalsModal })));
export const VoyageLog = lazy(() => loadLog().then((m) => ({ default: m.VoyageLog })));
export const VictoryModal = lazy(() => loadVictory().then((m) => ({ default: m.VictoryModal })));
export const CampaignModal = lazy(() => loadCampaign().then((m) => ({ default: m.CampaignModal })));
export const AmbienceSheet = lazy(() => loadAmbience().then((m) => ({ default: m.AmbienceSheet })));

/** Fetches them while the player is still in the menu, so that they open at once. */
export function preloadPanels(): void {
  for (const load of [loadGuide, loadMedals, loadLog, loadVictory, loadCampaign, loadAmbience]) {
    load().catch(() => {});
  }
}

/** A panel that cannot be downloaded must not take the match down with it. */
export class LazyPanel extends Component<{ readonly children: ReactNode }, { readonly hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override render() {
    if (this.state.hasFailed) {
      return (
        <div className="panel-failed" role="alert">
          {getT().lazy.failed}
        </div>
      );
    }
    return <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
