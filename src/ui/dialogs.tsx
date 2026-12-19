// Diálogos modales sencillos, llamables desde cualquier parte: showDialog({...}).
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

export interface DialogAction { label: string; primary?: boolean; onClick?: () => boolean | void | Promise<boolean | void> }
export interface DialogSpec { title: string; body: ReactNode; actions: DialogAction[] }

let current: DialogSpec | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export function showDialog(d: DialogSpec) { current = d; notify(); }
export function closeDialog() { current = null; notify(); }

export function DialogHost() {
  const spec = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => current);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (spec && !d.open) d.showModal();
    if (!spec && d.open) d.close();
  }, [spec]);
  return (
    <dialog ref={ref} onClose={() => { if (current) closeDialog(); }}>
      {spec && (
        <>
          <h2>{spec.title}</h2>
          <div>{spec.body}</div>
          <div className="btns">
            {spec.actions.map((a) => (
              <button key={a.label} className={a.primary ? 'pri' : ''}
                onClick={async () => { const keep = await a.onClick?.(); if (keep !== false && current === spec) closeDialog(); }}>
                {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </dialog>
  );
}
