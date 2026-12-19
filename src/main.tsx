import { createRoot } from 'react-dom/client';
import { normalizeProject, sampleProject } from './engine/sample';
import { startAudioSync } from './audio/audio';
import { startAutosave } from './cloud/sync';
import './cloud/auth';
import { startErrorReports } from './errors';
import { setupPWA } from './pwa';
import { loadProject } from './storage/idb';
import { store } from './store/store';
import { App } from './ui/App';
import './styles.css';

async function start() {
  startErrorReports();
  setupPWA();
  const saved = normalizeProject(await loadProject());
  store.project = saved ?? sampleProject();
  startAudioSync();
  startAutosave();
  createRoot(document.getElementById('root')!).render(<App />);
}

start();
