const GRIDFORGE_PORTAL_ROOT_ID = 'gf-portal-root';

export function getGridForgePortalRoot(doc?: Document): HTMLElement | null {
  const documentRef = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!documentRef) return null;
  const existing = documentRef.getElementById(GRIDFORGE_PORTAL_ROOT_ID);
  if (existing) return existing;
  const root = documentRef.createElement('div');
  root.id = GRIDFORGE_PORTAL_ROOT_ID;
  root.setAttribute('data-gf-portal-root', 'true');
  documentRef.body.appendChild(root);
  return root;
}
