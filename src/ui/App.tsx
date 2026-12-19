import { Component, useEffect, type ReactNode } from 'react';

/** Si algo falla al dibujar la interfaz, muestra un aviso en vez de una pantalla en blanco. */
class SafeArea extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message || $t('Error desconocido') }; }
  componentDidCatch(e: Error) { reportError(e, 'interfaz'); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h2>{$t('Algo salió mal')}</h2>
        <p>{$t('Tu proyecto está guardado en este dispositivo. Recarga la página para seguir.')}</p>
        <p className="note">{$t('Detalle: {v0}', { v0: this.state.error })}</p>
        <button className="pri" onClick={() => location.reload()}>{$t('Recargar')}</button>
      </div>
    );
  }
}
import { unlockAudio } from '../audio/audio';
import { reportError } from '../errors';
import { store } from '../store/store';
import { DialogHost } from './dialogs';
import { maybeStartTour, Tour } from './help';
import { SidePanel } from './panels';
import { copySelection, deleteSelection, pasteClipboard, Timeline } from './Timeline';
import { TopBar } from './TopBar';
import { ViewportView } from './ViewportView';
import { $t } from '../i18n';
import { CreatorHost } from './CharacterCreator';

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input,select,textarea')) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), f = 1 / store.project.fps;
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); }
      else if (mod && k === 'y') { e.preventDefault(); store.redo(); }
      else if (mod && k === 'c' && !getSelection()?.toString()) { e.preventDefault(); copySelection(); }
      else if (mod && k === 'v') { e.preventDefault(); pasteClipboard(); }
      else if (mod) return;
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection();
      else if (e.key === ' ') { e.preventDefault(); unlockAudio(); store.togglePlay(); }
      else if (e.key === 'ArrowRight') store.setTime(store.time + f);
      else if (e.key === 'ArrowLeft') store.setTime(store.time - f);
      else if (k === 'g') store.set('mode', 'translate');
      else if (k === 'r') store.set('mode', 'rotate');
      else if (k === 's') store.set('mode', 'scale');
      else if (k === 'c') store.set('viewCam', !store.viewCam);
    };
    addEventListener('keydown', onKey);
    maybeStartTour();
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <SafeArea>
    <div className="app">
      <TopBar />
      <ViewportView />
      <Timeline />
      <SidePanel />
      <DialogHost />
      <Tour />
      <CreatorHost />
    </div>
    </SafeArea>
  );
}
