import { useEffect, useState } from 'react';
import { newCode, type CloudProject, type CloudVersion } from '../cloud/api';
import {
  connect, deleteFromCloud, disconnect, listProjects, listVersions, openFromCloud, restoreVersion,
  saveToCloud, saveVersion, setAutosave, setProjectName, useCloud,
} from '../cloud/sync';
import { showDialog } from './dialogs';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const quiet = (p: Promise<unknown>) => p.catch(() => { /* el estado de la nube ya muestra el error */ });

function copy(text: string) {
  navigator.clipboard.writeText(text).catch(() => {
    showDialog({ title: 'Copia tu código', body: <textarea readOnly defaultValue={text} />, actions: [{ label: 'Cerrar' }] });
  });
}

function CodeDialogBody({ code }: { code: string }) {
  return (
    <>
      <p>Este es el código de tu nube. Es tu llave: con él abres tus proyectos en el celular, la computadora o cualquier otro dispositivo.</p>
      <p className="code-big">{code}</p>
      <p className="note">Guárdalo en un lugar seguro (por ejemplo, en tus notas o tu gestor de contraseñas). Quien lo tenga puede ver y cambiar tus proyectos. Si lo pierdes, no hay forma de recuperarlo.</p>
    </>
  );
}

export function CloudPanel() {
  const c = useCloud();
  const [typed, setTyped] = useState('');
  const [projects, setProjects] = useState<CloudProject[] | null>(null);
  const [versions, setVersions] = useState<CloudVersion[]>([]);
  const [label, setLabel] = useState('');
  const [show, setShow] = useState(false);

  const refresh = () => {
    if (!c.code) { setProjects(null); return; }
    listProjects().then(setProjects).catch(() => setProjects([]));
    listVersions().then(setVersions).catch(() => setVersions([]));
  };
  useEffect(refresh, [c.code, c.projectId, c.base]);

  const create = async () => {
    const code = newCode();
    try {
      await connect(code, true);
      showDialog({ title: 'Tu nube está lista', body: <CodeDialogBody code={code} />, actions: [{ label: 'Copiar código', onClick: () => { copy(code); return false; } }, { label: 'Ya lo guardé', primary: true }] });
    } catch { /* el estado muestra el error */ }
  };

  if (!c.code) return (
    <div className="pane">
      <h3>Tu nube</h3>
      <p className="note">Guarda tus proyectos, personajes y audios en internet para empezar en el celular y seguir en la computadora.</p>
      <div className="btns"><button className="pri" onClick={create} disabled={c.busy}>Crear mi nube</button></div>
      <div className="sec">¿Ya tienes una nube?</div>
      <label className="f"><span>Código</span>
        <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="e3d-xxxx-xxxx-…" autoCapitalize="off" autoCorrect="off" spellCheck={false} /><span />
      </label>
      <div className="btns"><button onClick={() => quiet(connect(typed, false))} disabled={c.busy || typed.trim().length < 24}>Conectar este dispositivo</button></div>
      {c.status && <p className="note status">{c.status}</p>}
    </div>
  );

  const resolveConflict = (mine: boolean) => {
    if (mine) quiet(saveToCloud({ force: true }));
    else if (c.projectId) quiet(openFromCloud(c.projectId));
  };

  return (
    <div className="pane">
      <h3>Tu nube</h3>
      <div className="cutrow">
        <span className="note" style={{ margin: 0 }}>Código</span>
        <code className="code-small">{show ? c.code : c.code.slice(0, 8) + '…' + c.code.slice(-4)}</code>
        <span className="btns">
          <button onClick={() => setShow(!show)}>{show ? 'Ocultar' : 'Ver'}</button>
          <button onClick={() => copy(c.code!)}>Copiar</button>
        </span>
      </div>
      {c.status && <p className={`note status${c.busy ? ' busy' : ''}`}>{c.status}</p>}

      {c.conflict && (
        <div className="conflict">
          <p><b>Este proyecto cambió en otro dispositivo.</b> ¿Cuál quieres conservar? El guardado automático está en pausa.</p>
          <div className="btns">
            <button onClick={() => resolveConflict(false)}>Abrir el de la nube</button>
            <button className="pri" onClick={() => resolveConflict(true)}>Sobrescribir con el mío</button>
          </div>
        </div>
      )}

      <div className="sec">Proyecto actual</div>
      <label className="f"><span>Nombre</span>
        <input type="text" value={c.projectName} onChange={(e) => setProjectName(e.target.value)} /><span />
      </label>
      <div className="btns">
        <button className="pri" disabled={c.busy} onClick={() => quiet(saveToCloud())}>{c.projectId ? 'Guardar cambios' : 'Guardar en la nube'}</button>
        {c.projectId && <button disabled={c.busy} onClick={() => quiet(saveToCloud({ asNew: true }))}>Guardar como nuevo</button>}
      </div>
      <label className="check">
        <input type="checkbox" checked={c.autosave} onChange={(e) => setAutosave(e.target.checked)} />
        Guardar solo en la nube unos segundos después de cada cambio
      </label>

      {c.projectId && (
        <>
          <div className="sec">Versiones de este proyecto</div>
          <div className="cutrow">
            <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nombre, p. ej. «antes del salto»" style={{ gridColumn: '1 / 3' }} />
            <button disabled={c.busy} onClick={() => { quiet(saveVersion(label || `Versión ${versions.length + 1}`)); setLabel(''); }}>Guardar versión</button>
          </div>
          {versions.map((v) => (
            <div className="cutrow" key={v.id}>
              <span className="note" style={{ margin: 0 }}>{when(v.created_at)}</span>
              <span className="vname">{v.label}</span>
              <button disabled={c.busy} onClick={() => quiet(restoreVersion(v.id, v.label))}>Recuperar</button>
            </div>
          ))}
          {!versions.length && <p className="note">Aún no hay versiones guardadas. Guarda una antes de un cambio grande.</p>}
        </>
      )}

      <div className="sec">Tus proyectos en la nube</div>
      <div className="olist">
        {projects?.map((pr) => (
          <div key={pr.id} className={`oi${pr.id === c.projectId ? ' sel' : ''}`}>
            <b>{pr.name}</b><small>{when(pr.updated_at)}</small>
            <button disabled={c.busy || pr.id === c.projectId} onClick={() => quiet(openFromCloud(pr.id))}>{pr.id === c.projectId ? 'Abierto' : 'Abrir'}</button>
            <button disabled={c.busy} onClick={() => showDialog({
              title: `¿Borrar «${pr.name}» de la nube?`,
              body: <p>Se borra con todas sus versiones y no se puede deshacer. La copia de este dispositivo no se toca.</p>,
              actions: [{ label: 'Cancelar' }, { label: 'Borrar', primary: true, onClick: async () => { await quiet(deleteFromCloud(pr.id)); refresh(); } }],
            })}>Borrar</button>
          </div>
        ))}
        {projects && !projects.length && <p className="note">Todavía no hay proyectos en tu nube.</p>}
        {!projects && <p className="note">Cargando…</p>}
      </div>
      <div className="btns" style={{ marginTop: 8 }}><button onClick={refresh}>Actualizar lista</button></div>

      <div className="sec">Este dispositivo</div>
      <div className="btns">
        <button onClick={() => showDialog({
          title: '¿Desconectar este dispositivo?',
          body: <p>Tus proyectos siguen en la nube. Para volver a verlos aquí necesitarás el código.</p>,
          actions: [{ label: 'Cancelar' }, { label: 'Desconectar', primary: true, onClick: () => disconnect() }],
        })}>Desconectar</button>
      </div>
    </div>
  );
}
