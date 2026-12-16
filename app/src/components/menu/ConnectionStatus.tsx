import { useEffect, useState } from 'react';
import type { ConnectionStatus as Status } from '../../hooks/useMultiplayerGame.ts';

/** After this long the server is probably asleep (Render spins it down when idle). */
const SLOW_AFTER_MS = 4000;

const LABELS: Readonly<Record<Status, string>> = {
  idle: 'Sin conexión con el servidor',
  connecting: 'Conectando con el servidor…',
  connected: 'Conectado al servidor',
  reconnecting: 'Conexión perdida. Reconectando…',
};

function SlowHint() {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return isSlow ? <small>El servidor está despertando. Puede tardar hasta un minuto.</small> : null;
}

export function ConnectionStatus({
  status,
  onRetry,
}: {
  readonly status: Status;
  readonly onRetry?: () => void;
}) {
  return (
    <div className={`connection-status is-${status}`} role="status">
      <span className="connection-light" aria-hidden="true" />
      <span className="connection-text">
        {LABELS[status]}
        {status === 'connecting' && <SlowHint />}
      </span>
      {status === 'idle' && onRetry && (
        <button type="button" className="connection-retry" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  );
}
