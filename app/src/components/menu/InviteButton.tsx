import { useState } from 'react';
import { getInviteUrl, shareInvite } from '../../utils/invite.ts';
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
  const url = getInviteUrl(code);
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
      {url && (
        <a
          className="invite-link"
          href={url}
          aria-label={t.menu.inviteLink}
          onClick={(e) => {
            // Opening it here would only reload this page: the link is for the others
            e.preventDefault();
            playUiTap();
            void shareInvite(code).then(setResult);
          }}
        >
          {url.replace(/^https?:\/\//, '')}
        </a>
      )}
      <small role="status">{result && FEEDBACK[result]}</small>
    </div>
  );
}
