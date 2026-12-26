import type { CameraBookmark } from '../../lib/storage';
import { sanitizeScroll, sanitizeViewbox, sanitizeZoom } from '../../lib/viewportUtils';
import { createSecureId, createSecureToken } from '../../lib/idUtils';
import type {
  LayoutSnapshot,
  TabViewportState,
  ViewportBookmarksSlice,
  WorkspaceSliceCreator,
} from './types';

export const VIEWPORT_SESSION_KEY_PREFIX = 'seaflow_viewport_';

export const loadSessionViewport = (tab: 'bpmn' | 'dmn' | 'form'): TabViewportState => {
  const fallback: TabViewportState = { zoom: 1, scroll: { x: 0, y: 0 } };
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return fallback;
  }
  try {
    const raw = window.sessionStorage.getItem(`${VIEWPORT_SESSION_KEY_PREFIX}${tab}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        zoom: sanitizeZoom(parsed.zoom, 1),
        scroll: sanitizeScroll(parsed.scroll, { x: 0, y: 0 }),
        viewbox: sanitizeViewbox(parsed.viewbox),
        updatedAt: parsed.updatedAt || Date.now(),
      };
    }
  } catch (e) {
    console.warn(`Failed to read sessionStorage viewport for ${tab}`, e);
  }
  return fallback;
};

export const saveSessionViewport = (tab: 'bpmn' | 'dmn' | 'form', viewport: TabViewportState): void => {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(`${VIEWPORT_SESSION_KEY_PREFIX}${tab}`, JSON.stringify(viewport));
  } catch (e) {
    console.warn(`Failed to persist sessionStorage viewport for ${tab}`, e);
  }
};

const defaultCameraBookmarks: CameraBookmark[] = [
  {
    id: 'bm-bpmn-customs',
    name: 'Subproceso Inspección Aduanera',
    type: 'bpmn',
    zoom: 1.15,
    scroll: { x: 300, y: 150 },
    viewbox: { x: 200, y: 100, width: 850, height: 600, scale: 1.15 },
    createdAt: Date.now() - 3600000,
  },
  {
    id: 'bm-bpmn-payment',
    name: 'Pasarela de Pago MBL',
    type: 'bpmn',
    zoom: 1.1,
    scroll: { x: 650, y: 220 },
    viewbox: { x: 550, y: 150, width: 900, height: 650, scale: 1.1 },
    createdAt: Date.now() - 3500000,
  },
  {
    id: 'bm-dmn-hazmat',
    name: 'Matriz Validación Hazmat (IMO)',
    type: 'dmn',
    zoom: 1,
    scroll: { x: 0, y: 0 },
    createdAt: Date.now() - 3400000,
  },
  {
    id: 'bm-form-customs',
    name: 'Sección Despacho Aduanero',
    type: 'form',
    zoom: 1,
    scroll: { x: 0, y: 320 },
    createdAt: Date.now() - 3300000,
  },
];

export const createViewportBookmarksSlice: WorkspaceSliceCreator<ViewportBookmarksSlice> = (set, get) => ({
  tabViewports: {
    bpmn: loadSessionViewport('bpmn'),
    dmn: loadSessionViewport('dmn'),
    form: loadSessionViewport('form'),
  },
  setTabViewport: (tab, viewport) =>
    set((state) => {
      const current = state.tabViewports[tab] || { zoom: 1, scroll: { x: 0, y: 0 } };
      const nextViewbox =
        viewport.viewbox !== undefined
          ? (sanitizeViewbox(viewport.viewbox) ?? sanitizeViewbox(current.viewbox))
          : sanitizeViewbox(current.viewbox);
      const updated: TabViewportState = {
        zoom: sanitizeZoom(viewport.zoom, sanitizeZoom(current.zoom, 1)),
        scroll: sanitizeScroll(viewport.scroll, sanitizeScroll(current.scroll, { x: 0, y: 0 })),
        viewbox: nextViewbox,
        updatedAt: Date.now(),
      };
      saveSessionViewport(tab, updated);
      return {
        tabViewports: {
          ...state.tabViewports,
          [tab]: updated,
        },
      };
    }),
  getTabViewport: (tab) => {
    const state = get();
    if (state.tabViewports && state.tabViewports[tab]) {
      return state.tabViewports[tab];
    }
    return loadSessionViewport(tab);
  },
  resetTabViewport: (tab) => {
    const resetVal: TabViewportState = { zoom: 1, scroll: { x: 0, y: 0 }, updatedAt: Date.now() };
    saveSessionViewport(tab, resetVal);
    set((state) => ({
      tabViewports: {
        ...state.tabViewports,
        [tab]: resetVal,
      },
    }));
  },

  layoutSnapshots: { bpmn: [], dmn: [] },
  saveLayoutSnapshot: (type, name, elements) =>
    set((state) => {
      const id = createSecureToken(8);
      const newSnapshot: LayoutSnapshot = { id, name, timestamp: Date.now(), elements };
      return {
        layoutSnapshots: {
          ...state.layoutSnapshots,
          [type]: [newSnapshot, ...(state.layoutSnapshots[type] || [])],
        },
      };
    }),
  deleteLayoutSnapshot: (type, id) =>
    set((state) => ({
      layoutSnapshots: {
        ...state.layoutSnapshots,
        [type]: (state.layoutSnapshots[type] || []).filter((s) => s.id !== id),
      },
    })),

  cameraBookmarks: defaultCameraBookmarks,
  addCameraBookmark: (type, name, customViewport) => {
    const vp = customViewport || get().getTabViewport(type);
    const newBookmark: CameraBookmark = {
      id: createSecureId('bm', 6),
      name:
        name.trim() ||
        `Bookmark ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      type,
      zoom: vp.zoom || 1,
      scroll: { x: vp.scroll?.x || 0, y: vp.scroll?.y || 0 },
      viewbox: vp.viewbox,
      createdAt: Date.now(),
    };
    set((state) => ({
      cameraBookmarks: [
        newBookmark,
        ...(Array.isArray(state.cameraBookmarks) ? state.cameraBookmarks : []),
      ],
    }));
    return newBookmark;
  },
  deleteCameraBookmark: (id) =>
    set((state) => ({
      cameraBookmarks: (Array.isArray(state.cameraBookmarks) ? state.cameraBookmarks : []).filter(
        (b) => b.id !== id
      ),
    })),
});
