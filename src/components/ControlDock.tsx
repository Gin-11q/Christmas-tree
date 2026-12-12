import React, { useRef } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ImagePlus,
  Music,
  RotateCw,
  Sparkles,
  Trees,
  VolumeX,
  X,
} from 'lucide-react';
import { THEME_LIST } from '../scene/themes';
import { GestureKind, GestureStatus, PhotoMemory, TreeMode, TreeThemeId } from '../types';

interface ControlDockProps {
  mode: TreeMode;
  morphValue: number;
  themeId: TreeThemeId;
  autoRotate: boolean;
  musicEnabled: boolean;
  dockCollapsed: boolean;
  photos: PhotoMemory[];
  focusedPhotoIndex: number | null;
  gestureStatus: GestureStatus;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onSelectMode: (mode: TreeMode) => void;
  onMorphChange: (value: number) => void;
  onSelectTheme: (id: TreeThemeId) => void;
  onToggleAutoRotate: () => void;
  onToggleMusic: () => void;
  onToggleGesture: () => void;
  onToggleDock: () => void;
  onUploadPhotos: (files: FileList) => void;
  onResetPhotos: () => void;
  onFocusPrevPhoto: () => void;
  onFocusNextPhoto: () => void;
  onExitPhotoFocus: () => void;
}

function getGestureLabel(g: GestureKind): string {
  switch (g) {
    case 'fist':
      return '握拳 · 聚合圣诞树';
    case 'open_palm':
      return '张开手掌 · 星云旋转';
    case 'pinch':
      return '捏合手指 · 聚焦照片';
    default:
      return '请将手掌置于画面中';
  }
}

export const ControlDock: React.FC<ControlDockProps> = ({
  mode,
  morphValue,
  themeId,
  autoRotate,
  musicEnabled,
  dockCollapsed,
  photos,
  focusedPhotoIndex,
  gestureStatus,
  videoRef,
  previewCanvasRef,
  onSelectMode,
  onMorphChange,
  onSelectTheme,
  onToggleAutoRotate,
  onToggleMusic,
  onToggleGesture,
  onToggleDock,
  onUploadPhotos,
  onResetPhotos,
  onFocusPrevPhoto,
  onFocusNextPhoto,
  onExitPhotoFocus,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const focusedPhoto = focusedPhotoIndex !== null ? photos[focusedPhotoIndex] : null;
  const hasUserPhotos = photos.some((p) => p.isUserUpload);

  return (
    <>
      {/* Hidden multi-photo file uploader */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadPhotos(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Haute-Editorial Top-Left Artistic Calligraphic Title Lockup */}
      <header
        className={`fixed top-5 left-6 sm:top-6 sm:left-8 z-20 pointer-events-none transition-opacity duration-300 ${
          dockCollapsed ? 'opacity-45' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-2 text-[9px] sm:text-[10px] font-display uppercase tracking-[0.36em] text-[#dec796]/80">
          <svg
            width="10"
            height="10"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
            className="text-[#ebd08e] shrink-0"
          >
            <path
              d="M6 0L7.15 4.85L12 6L7.15 7.15L6 12L4.85 7.15L0 6L4.85 4.85L6 0Z"
              fill="currentColor"
            />
          </svg>
          <span>Season&rsquo;s Greetings</span>
          <span className="inline-block h-px w-8 bg-gradient-to-r from-[#e5c782]/60 to-transparent" />
        </div>
        <h1 className="font-script inline-block -ml-1 px-1.5 py-0.5 text-[42px] sm:text-[54px] font-normal leading-[1.08] tracking-[0.02em] bg-gradient-to-b from-[#fffaf0] via-[#f1d89f] to-[#c79c4d] bg-clip-text text-transparent drop-shadow-[0_2px_18px_rgba(232,199,123,0.24)]">
          Merry Christmas
        </h1>
        <p className="mt-0.5 font-display italic text-xs sm:text-[13px] tracking-[0.22em] text-[#d4c29c]/75">
          Wishing You Peace &amp; Starlight
        </p>
      </header>

      {/* Subtle Gesture Error Notice (only when camera error occurs) */}
      {gestureStatus.error && (
        <div
          role="alert"
          className="fixed top-5 right-6 z-30 max-w-xs rounded-lg border border-[#e0bc6c]/30 bg-[#0d1220]/95 px-3.5 py-2.5 text-xs text-[#f2e8d5] shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="leading-relaxed">{gestureStatus.error}</p>
            <button
              type="button"
              onClick={onToggleGesture}
              aria-label="关闭提示"
              className="text-[#cbbda4] hover:text-white transition-colors shrink-0 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Compact Gesture Webcam Preview (Only mounted visually when gesture camera is active) */}
      <div
        className={`fixed right-5 bottom-24 z-20 transition-all duration-300 ${
          gestureStatus.active || gestureStatus.initializing
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <div className="w-[188px] rounded-lg border border-[#e0bc6c]/25 bg-[#0a0f1c]/95 p-2 shadow-xl">
          <div className="relative w-full aspect-[4/3] overflow-hidden rounded bg-[#050811]">
            <video ref={videoRef} playsInline muted className="hidden" />
            <canvas
              ref={previewCanvasRef}
              width={240}
              height={180}
              className="w-full h-full object-cover"
            />
            {gestureStatus.initializing && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#080d18]/90 text-[11px] text-[#e8c77b]">
                正在加载手势模型...
              </div>
            )}
          </div>
          <div className="mt-1.5 text-[11px] font-medium text-[#f2e8d5] truncate">
            {getGestureLabel(gestureStatus.gesture)}
          </div>
          <div className="mt-0.5 text-[10px] text-[#9aa4b8] leading-snug">
            握拳聚合 · 张掌散开 · 捏合/OK 打开照片
          </div>
        </div>
      </div>

      {/* Focused Photo Caption Strip (Above Bottom Dock) */}
      {focusedPhoto && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[98px] z-20 flex items-center gap-3 rounded-lg border border-[#e0bc6c]/30 bg-[#0b101e]/94 px-4 py-2 shadow-xl">
          <button
            type="button"
            onClick={onFocusPrevPhoto}
            aria-label="上一张照片"
            className="p-1 text-[#cbbda4] hover:text-[#f8e3ae] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-display text-base font-semibold text-[#f8f0df] whitespace-nowrap">
              {focusedPhoto.title}
            </span>
            <span className="text-[#8e9ab0]" aria-hidden="true">
              ·
            </span>
            <span className="text-[#cbbda4] tabular-nums whitespace-nowrap">
              {(focusedPhotoIndex ?? 0) + 1} / {photos.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onFocusNextPhoto}
            aria-label="下一张照片"
            className="p-1 text-[#cbbda4] hover:text-[#f8e3ae] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="h-3.5 w-px bg-white/15" />
          <button
            type="button"
            onClick={onExitPhotoFocus}
            className="text-xs text-[#e8c77b] hover:text-[#fff0c4] transition-colors whitespace-nowrap shrink-0"
          >
            返回全景
          </button>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion, Solid rgba Surface) */}
      <div
        className={`fixed left-1/2 bottom-4 z-20 -translate-x-1/2 flex flex-col items-center transition-transform duration-300 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse / Expand Tab */}
        <button
          type="button"
          onClick={onToggleDock}
          title="快捷键 H 切换隐藏"
          className="flex items-center gap-1.5 rounded-t-md border border-b-0 border-[#e0bc6c]/25 bg-[#0a0f1d]/92 px-3.5 py-1 text-[11px] font-medium text-[#cbbda4] hover:text-[#f8e3ae] transition-colors whitespace-nowrap shrink-0"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>展开控制 (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>沉浸壁纸模式 (H)</span>
            </>
          )}
        </button>

        {/* Horizontal Dock Body */}
        <div
          className="w-[min(940px,95vw)] rounded-xl border border-[#e0bc6c]/22 bg-[#0a0f1d]/92 px-3.5 py-2.5 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            {/* Zone 1: Mode Segmented Buttons */}
            <div className="flex items-center gap-1 rounded-lg bg-[#12192b] p-1">
              <button
                type="button"
                onClick={() => onSelectMode('tree')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'tree'
                    ? 'bg-[#e0bc6c] text-[#090d18]'
                    : 'text-[#cbbda4] hover:text-white'
                }`}
              >
                <Trees className="w-3.5 h-3.5" />
                <span>圣诞树</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('nebula')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'nebula'
                    ? 'bg-[#e0bc6c] text-[#090d18]'
                    : 'text-[#cbbda4] hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>星云绽放</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('focus')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'focus'
                    ? 'bg-[#e0bc6c] text-[#090d18]'
                    : 'text-[#cbbda4] hover:text-white'
                }`}
              >
                <span>回忆聚焦</span>
              </button>
            </div>

            {/* Zone 2: Morph Explosion Slider */}
            <div className="flex items-center gap-2.5 min-w-[135px] flex-1 max-w-[195px]">
              <label
                htmlFor="morph-slider"
                className="text-[11px] text-[#aeb7c9] whitespace-nowrap shrink-0"
              >
                聚散
              </label>
              <input
                id="morph-slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={morphValue}
                onChange={(e) => onMorphChange(parseFloat(e.target.value))}
                className="aurelia-slider w-full"
              />
              <span className="text-[11px] text-[#cbbda4] tabular-nums w-8 text-right shrink-0">
                {Math.round(morphValue * 100)}%
              </span>
            </div>

            {/* Zone 3: Theme Swatches */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#aeb7c9] hidden sm:inline whitespace-nowrap">
                配色
              </span>
              <div className="flex items-center gap-1.5">
                {THEME_LIST.map((t) => {
                  const selected = t.id === themeId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTheme(t.id)}
                      title={t.label}
                      aria-label={t.label}
                      className={`h-6 rounded-md px-2 text-[11px] font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'border-[#e8c77b] bg-[#1a2236] text-[#f8f0df]'
                          : 'border-white/10 bg-[#111728] text-[#aeb7c9] hover:text-white'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <span className="hidden md:inline">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Zone 4: Photos, Gesture Camera, Rotate & Music Box */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-md border border-[#e0bc6c]/35 bg-[#171f33] px-2.5 py-1.5 text-xs font-medium text-[#f4e4bc] hover:bg-[#222d47] transition-colors whitespace-nowrap shrink-0"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>上传照片</span>
              </button>

              {hasUserPhotos && (
                <button
                  type="button"
                  onClick={onResetPhotos}
                  title="恢复默认冬日画廊"
                  className="rounded-md border border-white/12 bg-[#12192b] px-2 py-1.5 text-[11px] text-[#aeb7c9] hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  重置
                </button>
              )}

              <button
                type="button"
                onClick={onToggleGesture}
                title="开启摄像头隔空手势操控"
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  gestureStatus.active || gestureStatus.initializing
                    ? 'border-[#e0bc6c] bg-[#e0bc6c]/18 text-[#f8e3ae]'
                    : 'border-white/12 bg-[#12192b] text-[#cbbda4] hover:text-white'
                }`}
              >
                {gestureStatus.active ? (
                  <Camera className="w-3.5 h-3.5" />
                ) : (
                  <CameraOff className="w-3.5 h-3.5" />
                )}
                <span>手势</span>
              </button>

              <button
                type="button"
                onClick={onToggleAutoRotate}
                title={autoRotate ? '暂停旋转 (Space)' : '开启旋转 (Space)'}
                aria-label="切换自动旋转"
                className={`rounded-md border p-1.5 transition-colors shrink-0 ${
                  autoRotate
                    ? 'border-[#e0bc6c]/40 bg-[#1a2236] text-[#f4e4bc]'
                    : 'border-white/12 bg-[#12192b] text-[#8f99ad] hover:text-white'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onToggleMusic}
                title={musicEnabled ? '关闭八音盒' : '播放圣诞八音盒'}
                aria-label="切换圣诞八音盒"
                className={`rounded-md border p-1.5 transition-colors shrink-0 ${
                  musicEnabled
                    ? 'border-[#e0bc6c]/40 bg-[#1a2236] text-[#f4e4bc]'
                    : 'border-white/12 bg-[#12192b] text-[#8f99ad] hover:text-white'
                }`}
              >
                {musicEnabled ? (
                  <Music className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
