import { useState } from 'react';
import { shareInvite } from '../../utils/invite.ts';
import type { ShareResult } from '../../utils/invite.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { GameIcon } from '../hud/GameIcons.tsx';

const FEEDBACK: Readonly<Record<ShareResult, string>> = {
  shared: 'Invitación enviada.',
  copied: 'Enlace copiado. Pégalo donde quieras.',
  cancelled: '',
  failed: 'No se pudo copiar. Dicta el código a tu tripulación.',
};

export function InviteButton({ code }: { readonly code: string }) {
  const [result, setResult] = useState<ShareResult | null>(null);
  return (
    <div className="invite-row">
      <span className="invite-code" aria-label={`Código ${code.split('').join(' ')}`}>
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
        Compartir enlace
      </button>
      <small role="status">{result && FEEDBACK[result]}</small>
    </div>
  );
}
