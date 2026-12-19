import { unlockAudio } from '../audio/audio';
import { install, useCanInstall } from '../pwa';
import { store, useStore, useTime } from '../store/store';
import { startExportFlow } from './exportFlow';
import { openHelp } from './help';
import { Icon } from './icons';
import { $t } from '../i18n';

export function TopBar() {
  const s = useStore();
  const t = useTime(3);
  const canInstall = useCanInstall();
  const p = s.project;
  return (
    <header className="top">
      <h1 className="brand"><i />{$t('Estudio 3D')}</h1>
      <span className="brk" />
      <div className="grp g-undo">
        <button onClick={() => store.undo()} disabled={!s.history.canUndo} aria-label={$t('Deshacer')} title={$t('Deshacer (Ctrl+Z)')}><Icon name="undo" /></button>
        <button onClick={() => store.redo()} disabled={!s.history.canRedo} aria-label={$t('Rehacer')} title={$t('Rehacer (Ctrl+Y)')}><Icon name="redo" /></button>
      </div>
      <div className="grp g-play">
        <button onClick={() => store.setTime(0)} aria-label={$t('Ir al inicio')}><Icon name="first" /></button>
        <button className="pri" data-tour="play" onClick={() => { unlockAudio(); store.togglePlay(); }} aria-label={s.playing ? $t('Pausar') : $t('Reproducir')}>
          <Icon name={s.playing ? 'pause' : 'play'} />
        </button>
        <button onClick={() => store.setTime(p.duration)} aria-label={$t('Ir al final')}><Icon name="last" /></button>
      </div>
      <span className="time">{$t('{v0} / {v1} s · fotograma {v2}', { v0: t.toFixed(2), v1: p.duration.toFixed(2), v2: Math.round(t * p.fps) })}</span>
      <span className="sp" />
      {canInstall && <button className="b-inst" onClick={install}><Icon name="install" />{$t('Instalar')}</button>}
      <button className={`b-cam${s.viewCam ? ' on' : ''}`} onClick={() => store.set('viewCam', !s.viewCam)} title={$t('Ver a través de la cámara activa')}>
        <Icon name="cam" /><span className="lbl">{$t('Cámara')}</span>
      </button>
      <button className="b-help" onClick={openHelp} aria-label={$t('Ayuda')} title={$t('Ayuda, atajos y créditos')}>?</button>
      <button className="pri b-exp" data-tour="exportar" onClick={startExportFlow}>{$t('Exportar')}</button>
    </header>
  );
}
