import { useEffect, useState } from 'react';
import { newCode, type CloudProject, type CloudVersion } from '../cloud/api';
import { logout, sendLogin, verifyCode } from '../cloud/auth';
import {
  claimCode, connect, deleteFromCloud, usage, disconnect, listProjects, listVersions, openFromCloud, restoreVersion,
  saveToCloud, saveVersion, setAutosave, setProjectName, useCloud,
} from '../cloud/sync';
import { showDialog } from './dialogs';
import { $t, fmt } from '../i18n';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const quiet = (p: Promise<unknown>) => p.catch(() => { /* el estado de la nube ya muestra el error */ });

function copy(text: string) {
  navigator.clipboard.writeText(text).catch(() => {
    showDialog({ title: $t('Copia tu código'), body: <textarea readOnly defaultValue={text} />, actions: [{ label: $t('Cerrar') }] });
  });
}

function CodeDialogBody({ code }: { code: string }) {
  return (
    <>
      <p>{$t('Este es el código de tu nube. Es tu llave: con él abres tus proyectos en el celular, la computadora o cualquier otro dispositivo.')}</p>
      <p className="code-big">{code}</p>
      <p className="note">{$t('Guárdalo en un lugar seguro (por ejemplo, en tus notas o tu gestor de contraseñas). Quien lo tenga puede ver y cambiar tus proyectos. Si lo pierdes, no hay forma de recuperarlo.')}</p>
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
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [authMsg, setAuthMsg] = useState('');
  const [used, setUsed] = useState<number | null>(null);
  const [claimText, setClaimText] = useState('');
  const on = !!c.code || !!c.email;

  const refresh = () => {
    if (!on) { setProjects(null); return; }
    usage().then(setUsed).catch(() => setUsed(null));
    listProjects().then(setProjects).catch(() => setProjects([]));
    listVersions().then(setVersions).catch(() => setVersions([]));
  };
  useEffect(refresh, [c.code, c.email, c.projectId, c.base]);

  const create = async () => {
    const code = newCode();
    try {
      await connect(code, true);
      showDialog({ title: $t('Tu nube está lista'), body: <CodeDialogBody code={code} />, actions: [{ label: $t('Copiar código'), onClick: () => { copy(code); return false; } }, { label: $t('Ya lo guardé'), primary: true }] });
    } catch { /* el estado muestra el error */ }
  };

  const send = async () => {
    setAuthMsg('');
    try { await sendLogin(email); setSent(true); } catch (e) { setAuthMsg((e as Error).message); }
  };
  const enter = async () => {
    setAuthMsg('');
    try { await verifyCode(email, otp); } catch (e) { setAuthMsg((e as Error).message); }
  };

  if (!on) return (
    <div className="pane">
      <h3>{$t('Tu nube')}</h3>
      <p className="note">{$t('Guarda tus proyectos, personajes y audios en internet para empezar en el celular y seguir en la computadora.')}</p>
      <div className="sec">{$t('Entra con tu correo')}</div>
      {!sent ? (
        <>
          <label className="f"><span>{$t('Correo')}</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={$t('tu@correo.com')} autoComplete="email" inputMode="email" /><span />
          </label>
          <div className="btns"><button className="pri" onClick={send} disabled={!/^\S+@\S+\.\S+$/.test(email)}>{$t('Enviarme el acceso')}</button></div>
          <p className="note">{$t('Te llega un correo para entrar, sin contraseña. Si cambias de dispositivo, entras con el mismo correo.')}</p>
        </>
      ) : (
        <>
          <p className="note" style={{ marginTop: 0 }}>{$t('Te enviamos un correo a')} <b>{email}</b>{$t('. Toca el enlace, o escribe aquí el código si el correo trae uno.')}</p>
          <label className="f"><span>{$t('Código')}</span>
            <input type="text" value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" /><span />
          </label>
          <div className="btns">
            <button className="pri" onClick={enter} disabled={otp.trim().length < 6}>{$t('Entrar')}</button>
            <button onClick={() => { setSent(false); setOtp(''); }}>{$t('Usar otro correo')}</button>
          </div>
        </>
      )}
      {authMsg && <p className="note err">{authMsg}</p>}
      <div className="sec">{$t('O sin correo: nube con código secreto')}</div>
      <div className="btns"><button onClick={create} disabled={c.busy}>{$t('Crear nube con código')}</button></div>
      <label className="f"><span>{$t('Código')}</span>
        <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={$t('e3d-xxxx-xxxx-…')} autoCapitalize="off" autoCorrect="off" spellCheck={false} /><span />
      </label>
      <div className="btns"><button onClick={() => quiet(connect(typed, false))} disabled={c.busy || typed.trim().length < 24}>{$t('Conectar este dispositivo')}</button></div>
      {c.status && <p className="note status">{c.status}</p>}
    </div>
  );

  const resolveConflict = (mine: boolean) => {
    if (mine) quiet(saveToCloud({ force: true }));
    else if (c.projectId) quiet(openFromCloud(c.projectId));
  };

  return (
    <div className="pane">
      <h3>{$t('Tu nube')}</h3>
      {c.email ? (
        <div className="cutrow">
          <span className="note" style={{ margin: 0 }}>{$t('Cuenta')}</span>
          <b className="vname">{c.email}</b>
          <button onClick={() => logout()}>{$t('Cerrar sesión')}</button>
        </div>
      ) : (
        <div className="cutrow">
          <span className="note" style={{ margin: 0 }}>{$t('Código')}</span>
          <code className="code-small">{show ? c.code : c.code!.slice(0, 8) + '…' + c.code!.slice(-4)}</code>
          <span className="btns">
            <button onClick={() => setShow(!show)}>{show ? $t('Ocultar') : $t('Ver')}</button>
            <button onClick={() => copy(c.code!)}>{$t('Copiar')}</button>
          </span>
        </div>
      )}
      {used !== null && <p className="note">{$t('Espacio usado: {v0} MB de 500 MB.', { v0: fmt(used / 1048576) })}</p>}
      {c.email && (
        <div className="claim">
          <p className="note" style={{ margin: '0 0 6px' }}>{c.lastCode ? $t('En este dispositivo usabas una nube con código. Puedes pasar sus proyectos y archivos a tu cuenta.') : $t('¿Tienes una nube con código? Pásala a tu cuenta para no depender del código.')}</p>
          <div className="cutrow">
            <input type="text" value={claimText || c.lastCode || ''} onChange={(e) => setClaimText(e.target.value)} placeholder={$t('e3d-xxxx-…')} style={{ gridColumn: '1 / 3' }} aria-label={$t('Código de la nube')} />
            <button disabled={c.busy || (claimText || c.lastCode || '').length < 24} onClick={() => quiet(claimCode(claimText || c.lastCode!).then(() => { setClaimText(''); refresh(); }))}>{$t('Pasar a mi cuenta')}</button>
          </div>
        </div>
      )}
      {c.status && <p className={`note status${c.busy ? ' busy' : ''}`}>{c.status}</p>}

      {c.conflict && (
        <div className="conflict">
          <p><b>{$t('Este proyecto cambió en otro dispositivo.')}</b> {$t('¿Cuál quieres conservar? El guardado automático está en pausa.')}</p>
          <div className="btns">
            <button onClick={() => resolveConflict(false)}>{$t('Abrir el de la nube')}</button>
            <button className="pri" onClick={() => resolveConflict(true)}>{$t('Sobrescribir con el mío')}</button>
          </div>
        </div>
      )}

      <div className="sec">{$t('Proyecto actual')}</div>
      <label className="f"><span>{$t('Nombre')}</span>
        <input type="text" value={c.projectName} onChange={(e) => setProjectName(e.target.value)} /><span />
      </label>
      <div className="btns">
        <button className="pri" disabled={c.busy} onClick={() => quiet(saveToCloud())}>{c.projectId ? $t('Guardar cambios') : $t('Guardar en la nube')}</button>
        {c.projectId && <button disabled={c.busy} onClick={() => quiet(saveToCloud({ asNew: true }))}>{$t('Guardar como nuevo')}</button>}
      </div>
      <label className="check">
        <input type="checkbox" checked={c.autosave} onChange={(e) => setAutosave(e.target.checked)} />
        {$t('Guardar solo en la nube unos segundos después de cada cambio')}
      </label>

      {c.projectId && (
        <>
          <div className="sec">{$t('Versiones de este proyecto')}</div>
          <div className="cutrow">
            <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={$t('Nombre, p. ej. «antes del salto»')} style={{ gridColumn: '1 / 3' }} />
            <button disabled={c.busy} onClick={() => { quiet(saveVersion(label || $t('Versión {v0}', { v0: versions.length + 1 }))); setLabel(''); }}>{$t('Guardar versión')}</button>
          </div>
          {versions.map((v) => (
            <div className="cutrow" key={v.id}>
              <span className="note" style={{ margin: 0 }}>{when(v.created_at)}</span>
              <span className="vname">{v.label}</span>
              <button disabled={c.busy} onClick={() => quiet(restoreVersion(v.id, v.label))}>{$t('Recuperar')}</button>
            </div>
          ))}
          {!versions.length && <p className="note">{$t('Aún no hay versiones guardadas. Guarda una antes de un cambio grande.')}</p>}
        </>
      )}

      <div className="sec">{$t('Tus proyectos en la nube')}</div>
      <div className="olist">
        {projects?.map((pr) => (
          <div key={pr.id} className={`oi${pr.id === c.projectId ? ' sel' : ''}`}>
            <b>{pr.name}</b><small>{when(pr.updated_at)}</small>
            <button disabled={c.busy || pr.id === c.projectId} onClick={() => quiet(openFromCloud(pr.id))}>{pr.id === c.projectId ? $t('Abierto') : $t('Abrir')}</button>
            <button disabled={c.busy} onClick={() => showDialog({
              title: $t('¿Borrar «{v0}» de la nube?', { v0: pr.name }),
              body: <p>{$t('Se borra con todas sus versiones y no se puede deshacer. La copia de este dispositivo no se toca.')}</p>,
              actions: [{ label: $t('Cancelar') }, { label: $t('Borrar'), primary: true, onClick: async () => { await quiet(deleteFromCloud(pr.id)); refresh(); } }],
            })}>{$t('Borrar')}</button>
          </div>
        ))}
        {projects && !projects.length && <p className="note">{$t('Todavía no hay proyectos en tu nube.')}</p>}
        {!projects && <p className="note">{$t('Cargando…')}</p>}
      </div>
      <div className="btns" style={{ marginTop: 8 }}><button onClick={refresh}>{$t('Actualizar lista')}</button></div>

      <div className="sec">{$t('Este dispositivo')}</div>
      <div className="btns">
        <button onClick={() => showDialog({
          title: c.email ? $t('¿Cerrar sesión en este dispositivo?') : $t('¿Desconectar este dispositivo?'),
          body: <p>{$t('Tus proyectos siguen en la nube. Para volver a verlos aquí necesitarás {v0}.', { v0: c.email ? $t('entrar con tu correo') : $t('el código') })}</p>,
          actions: [{ label: $t('Cancelar') }, { label: c.email ? $t('Cerrar sesión') : $t('Desconectar'), primary: true, onClick: () => { if (c.email) logout(); else disconnect(); } }],
        })}>{$t('Desconectar')}</button>
      </div>
    </div>
  );
}
