const P = {
  undo: 'M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62A7.95 7.95 0 0 1 20.1 16l2.37-.78A10.5 10.5 0 0 0 12.5 8z',
  redo: 'M18.4 10.6A10.46 10.46 0 0 0 1.53 15.22L3.9 16a7.95 7.95 0 0 1 12.72-3.62L13 16h9V7z',
  first: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
  last: 'M6 18l8.5-6L6 6zM16 6h2v12h-2z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  cam: 'M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11z',
  install: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
};
export function Icon({ name }: { name: keyof typeof P }) {
  return <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} /></svg>;
}
