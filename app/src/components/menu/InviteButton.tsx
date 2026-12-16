import { useState } from 'react';
import { shareInvite } from '../../utils/invite.ts';
import type { ShareResult } from '../../utils/invite.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { GameIcon } from '../hud/GameIcons.tsx';
import { getT, useT } from '../../i18n/index.ts';

const FEEDBACK: Readonly<Record<ShareResult, string>> = {
  get shared() { return getT().inviteButton.shared; },
  get copied() { return getT().inviteButton.copied; },
  cancelled: '',
  get failed() { return getT().inviteButton.failed; },
};

export function InviteButton({ code }: { readonly code: string }) {
  const t = useT();
  const [result, setResult] = useState<ShareResult | null>(null);
  return (
    <div className="invite-row">
      <span className="invite-code" aria-label={t.inviteButton.code(code.split('').join(' '))}>
        {code}
      </span>
      <button
        type="button"
        className="add-bot-btn"
        onClick={() => {
          playUiTap();
          void shareInvite(code).then(setResult);
        }}
      >
        <GameIcon name="share" size={16} />
        {t.inviteButton.share}
      </button>
      <small role="status">{result && FEEDBACK[result]}</small>
    </div>
  );
}
