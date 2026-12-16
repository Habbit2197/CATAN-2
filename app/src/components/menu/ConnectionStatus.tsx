import { useEffect, useState } from 'react';
import type { ConnectionStatus as Status } from '../../hooks/useMultiplayerGame.ts';
import { getT, useT } from '../../i18n/index.ts';

/** After this long the server is probably asleep (Render spins it down when idle). */
const SLOW_AFTER_MS = 4000;

const LABELS: Readonly<Record<Status, string>> = {
  get idle() { return getT().connection.idle; },
  get connecting() { return getT().connection.connecting; },
  get connected() { return getT().connection.connected; },
  get reconnecting() { return getT().connection.reconnecting; },
};

function SlowHint() {
  const t = useT();
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return isSlow ? <small>{t.connection.slow}</small> : null;
}

export function ConnectionStatus({
  status,
  onRetry,
}: {
  readonly status: Status;
  readonly onRetry?: () => void;
}) {
  const t = useT();
  return (
    <div className={`connection-status is-${status}`} role="status">
      <span className="connection-light" aria-hidden="true" />
      <span className="connection-text">
        {LABELS[status]}
        {status === 'connecting' && <SlowHint />}
      </span>
      {status === 'idle' && onRetry && (
        <button type="button" className="connection-retry" onClick={onRetry}>
          {t.connection.retry}
        </button>
      )}
    </div>
  );
}
