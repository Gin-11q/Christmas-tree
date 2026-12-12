import { useCallback, useEffect, useRef, useState } from 'react';
import { WinterMusicBox } from './audio/musicBox';
import { ControlDock } from './components/ControlDock';
import { HandGestureController } from './gesture/handTracker';
import { ChristmasSceneEngine } from './scene/ChristmasSceneEngine';
import { DEFAULT_MEMORIES } from './scene/proceduralTextures';
import { GestureStatus, PhotoMemory, TreeMode, TreeThemeId } from './types';

function createInitialMemories(): PhotoMemory[] {
  return DEFAULT_MEMORIES.map((m, idx) => ({
    id: `preset-${idx}`,
    title: m.title,
    subtitle: m.subtitle,
    presetIndex: idx,
    isUserUpload: false,
  }));
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ChristmasSceneEngine | null>(null);
  const handTrackerRef = useRef<HandGestureController | null>(null);
  const musicBoxRef = useRef<WinterMusicBox | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const [mode, setMode] = useState<TreeMode>('tree');
  const [morphValue, setMorphValue] = useState(0);
  const [themeId, setThemeId] = useState<TreeThemeId>('champagne');
  const [autoRotate, setAutoRotate] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [photos, setPhotos] = useState<PhotoMemory[]>(() => createInitialMemories());
  const [focusedPhotoIndex, setFocusedPhotoIndex] = useState<number | null>(null);
  const [gestureStatus, setGestureStatus] = useState<GestureStatus>({
    active: false,
    initializing: false,
    gesture: 'none',
    error: null,
    handX: 0,
  });

  // Mount Three.js engine once in isolated ref container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const musicBox = new WinterMusicBox();
    musicBoxRef.current = musicBox;

    const engine = new ChristmasSceneEngine(mountEl, 'champagne', photos, {
      onPhotoFocused: (idx) => {
        setFocusedPhotoIndex(idx);
        if (idx !== null) {
          musicBox.playSparkleChime(true);
        }
      },
      onModeChanged: (newMode) => {
        setMode(newMode);
      },
      onMorphProgress: (val) => {
        setMorphValue((prev) => (Math.abs(prev - val) > 0.015 ? val : prev));
      },
    });
    engineRef.current = engine;

    return () => {
      handTrackerRef.current?.stop();
      handTrackerRef.current = null;
      musicBox.dispose();
      musicBoxRef.current = null;
      engine.dispose();
      engineRef.current = null;
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
    // Intentionally mounted once for stable WebGL lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectMode = useCallback((nextMode: TreeMode) => {
    setMode(nextMode);
    if (nextMode === 'tree') setMorphValue(0);
    if (nextMode === 'nebula') setMorphValue(1);
    engineRef.current?.setMode(nextMode);
    musicBoxRef.current?.playSparkleChime(nextMode !== 'tree');
  }, []);

  const handleMorphChange = useCallback((value: number) => {
    setMorphValue(value);
    engineRef.current?.setMorphSlider(value);
  }, []);

  const handleSelectTheme = useCallback((nextTheme: TreeThemeId) => {
    setThemeId(nextTheme);
    engineRef.current?.setTheme(nextTheme);
  }, []);

  const handleToggleAutoRotate = useCallback(() => {
    setAutoRotate((prev) => {
      const next = !prev;
      engineRef.current?.setAutoRotate(next);
      return next;
    });
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicEnabled((prev) => {
      const next = !prev;
      if (next) musicBoxRef.current?.start();
      else musicBoxRef.current?.stop();
      return next;
    });
  }, []);

  const handleUploadPhotos = useCallback((files: FileList) => {
    const uploaded: PhotoMemory[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 18) || `回忆 #${i + 1}`;
      uploaded.push({
        id: `upload-${Date.now()}-${i}`,
        title: cleanName,
        subtitle: 'Personal Memory',
        sourceUrl: url,
        isUserUpload: true,
      });
    }
    if (uploaded.length === 0) return;

    setPhotos((prev) => {
      const existingUploads = prev.filter((p) => p.isUserUpload);
      const nextList = [...uploaded, ...existingUploads];
      // Pad with default keepsakes if fewer than 6 uploaded so tree stays richly adorned
      const combined =
        nextList.length >= 6
          ? nextList.slice(0, 16)
          : [
              ...nextList,
              ...createInitialMemories().slice(0, Math.max(0, 8 - nextList.length)),
            ];
      void engineRef.current?.updatePhotos(combined);
      return combined;
    });
    musicBoxRef.current?.playSparkleChime(true);
  }, []);

  const handleResetPhotos = useCallback(() => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrlsRef.current = [];
    const defaults = createInitialMemories();
    setPhotos(defaults);
    setFocusedPhotoIndex(null);
    engineRef.current?.focusPhoto(null);
    void engineRef.current?.updatePhotos(defaults);
  }, []);

  const handleToggleGesture = useCallback(() => {
    if (gestureStatus.active || gestureStatus.initializing || gestureStatus.error) {
      handTrackerRef.current?.stop();
      handTrackerRef.current = null;
      setGestureStatus({
        active: false,
        initializing: false,
        gesture: 'none',
        error: null,
        handX: 0,
      });
      return;
    }

    const videoEl = videoRef.current;
    const canvasEl = previewCanvasRef.current;
    if (!videoEl || !canvasEl) return;

    setGestureStatus({
      active: false,
      initializing: true,
      gesture: 'none',
      error: null,
      handX: 0,
    });

    const controller = new HandGestureController({
      onReady: () => {
        setGestureStatus((s) => ({ ...s, active: true, initializing: false, error: null }));
      },
      onError: (message) => {
        setGestureStatus({
          active: false,
          initializing: false,
          gesture: 'none',
          error: message,
          handX: 0,
        });
      },
      onGestureChange: (gesture, handX) => {
        setGestureStatus((s) => (s.gesture === gesture ? s : { ...s, gesture, handX }));
        if (gesture === 'fist') {
          engineRef.current?.setMode('tree');
          musicBoxRef.current?.playSparkleChime(false);
        } else if (gesture === 'open_palm') {
          engineRef.current?.setMode('nebula');
          musicBoxRef.current?.playSparkleChime(true);
        } else if (gesture === 'pinch') {
          engineRef.current?.grabPhotoByGesture();
          musicBoxRef.current?.playSparkleChime(true);
        }
      },
      onPalmMove: (velX) => {
        engineRef.current?.applyGestureSpin(velX * 1.25);
      },
    });

    handTrackerRef.current = controller;
    void controller.start(videoEl, canvasEl);
  }, [gestureStatus.active, gestureStatus.initializing, gestureStatus.error]);

  // Keyboard shortcuts: H hide HUD, 1/2/3 modes, Left/Right photo cycling, Esc exit focus, Space rotate
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.key === '1') {
        handleSelectMode('tree');
      } else if (e.key === '2') {
        handleSelectMode('nebula');
      } else if (e.key === '3') {
        handleSelectMode('focus');
      } else if (e.key === 'Escape') {
        engineRef.current?.focusPhoto(null);
      } else if (e.key === 'ArrowRight') {
        engineRef.current?.focusNextPhoto(1);
      } else if (e.key === 'ArrowLeft') {
        engineRef.current?.focusNextPhoto(-1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleToggleAutoRotate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectMode, handleToggleAutoRotate]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#050811]">
      {/* Dedicated isolated WebGL canvas mount container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="3D 圣诞树交互场景"
      />

      {/* Semantic HUD & Collapsible Bottom Dock */}
      <ControlDock
        mode={mode}
        morphValue={morphValue}
        themeId={themeId}
        autoRotate={autoRotate}
        musicEnabled={musicEnabled}
        dockCollapsed={dockCollapsed}
        photos={photos}
        focusedPhotoIndex={focusedPhotoIndex}
        gestureStatus={gestureStatus}
        videoRef={videoRef}
        previewCanvasRef={previewCanvasRef}
        onSelectMode={handleSelectMode}
        onMorphChange={handleMorphChange}
        onSelectTheme={handleSelectTheme}
        onToggleAutoRotate={handleToggleAutoRotate}
        onToggleMusic={handleToggleMusic}
        onToggleGesture={handleToggleGesture}
        onToggleDock={() => setDockCollapsed((c) => !c)}
        onUploadPhotos={handleUploadPhotos}
        onResetPhotos={handleResetPhotos}
        onFocusPrevPhoto={() => engineRef.current?.focusNextPhoto(-1)}
        onFocusNextPhoto={() => engineRef.current?.focusNextPhoto(1)}
        onExitPhotoFocus={() => engineRef.current?.focusPhoto(null)}
      />
    </main>
  );
}
