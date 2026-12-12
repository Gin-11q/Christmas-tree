export type TreeMode = 'tree' | 'nebula' | 'focus';

export type TreeThemeId = 'champagne' | 'frost' | 'crimson';

export type GestureKind = 'none' | 'fist' | 'open_palm' | 'pinch';

export interface ThemePalette {
  id: TreeThemeId;
  label: string;
  swatch: string;
  backgroundHex: number;
  fogHex: number;
  foliageDark: number;
  foliageMid: number;
  foliageTip: number;
  frostTint: number;
  ornamentPrimary: number;
  ornamentSecondary: number;
  ornamentAccent: number;
  finialColor: number;
  ribbonColor: number;
  fairyLightColors: number[];
  starColor: number;
  starEmissive: number;
  skirtColor: number;
  keyLightHex: number;
  rimLightHex: number;
  innerLightHex: number;
  dustPrimary: number;
  dustSecondary: number;
  giftPalettes: Array<{ box: number; lid: number; ribbon: number }>;
}

export interface PhotoMemory {
  id: string;
  title: string;
  subtitle: string;
  sourceUrl?: string; // ObjectURL for user uploaded files
  presetIndex?: number; // Index for built-in procedural keepsakes
  isUserUpload: boolean;
}

export interface GestureStatus {
  active: boolean;
  initializing: boolean;
  gesture: GestureKind;
  error: string | null;
  handX: number; // normalized -1..1
}

export interface SceneCallbacks {
  onPhotoFocused: (photoIndex: number | null) => void;
  onModeChanged: (mode: TreeMode) => void;
  onMorphProgress?: (value: number) => void;
}
