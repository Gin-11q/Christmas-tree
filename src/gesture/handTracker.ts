import { FilesetResolver, HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { GestureKind } from '../types';

export interface HandTrackerCallbacks {
  onGestureChange: (gesture: GestureKind, handX: number) => void;
  onPalmMove: (deltaX: number) => void;
  onError: (message: string) => void;
  onReady: () => void;
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Real-time webcam MediaPipe HandLandmarker controller recognizing:
 * - Fist (握拳) -> Smoothly gather back into Christmas Tree
 * - Open Palm (张开手掌) -> Smoothly bloom into Nebula + horizontal hand pan rotation
 * - Pinch / OK (拇指食指捏合) -> Grab & open a memory photo
 */
export class HandGestureController {
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private previewCanvas: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private callbacks: HandTrackerCallbacks;
  private running = false;
  private rafId = 0;
  private lastVideoTime = -1;
  private lastInferenceTime = 0;

  // Stability & smoothing state
  private stableGesture: GestureKind = 'none';
  private pendingGesture: GestureKind = 'none';
  private pendingFrames = 0;
  private lastTriggerTime = 0;
  private smoothedPalmX: number | null = null;
  private prevSmoothedPalmX: number | null = null;
  private smoothedVelX = 0;
  private smoothedPinchDist = 1;
  private smoothedAvgTipDist = 1.4;

  constructor(callbacks: HandTrackerCallbacks) {
    this.callbacks = callbacks;
  }

  public async start(videoEl: HTMLVideoElement, previewCanvas: HTMLCanvasElement) {
    this.video = videoEl;
    this.previewCanvas = previewCanvas;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('当前浏览器不支持摄像头访问，请使用鼠标拖拽与底部控制栏交互。');
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 160, height: 120, facingMode: 'user' },
        audio: false,
      });

      this.video.srcObject = this.stream;
      await this.video.play();

      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm'
      );

      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });

      this.running = true;
      this.callbacks.onReady();
      this.loop();
    } catch (err) {
      this.stop();
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? '未授权摄像头权限，可继续使用鼠标与快捷按钮操控圣诞树。'
          : err instanceof Error
            ? err.message
            : '手势识别模型初始化失败，请检查网络或继续使用键鼠交互。';
      this.callbacks.onError(msg);
    }
  }

  private classifyHand(lm: NormalizedLandmark[]): {
    gesture: GestureKind;
    palmX: number;
    isPinchVisual: boolean;
  } {
    const wrist = lm[0];
    const thumbTip = lm[4];
    const indexMcp = lm[5];
    const indexPip = lm[6];
    const indexTip = lm[8];
    const middlePip = lm[10];
    const middleTip = lm[12];
    const ringPip = lm[14];
    const ringTip = lm[16];
    const pinkyPip = lm[18];
    const pinkyTip = lm[20];

    const dist = (a: NormalizedLandmark, b: NormalizedLandmark) =>
      Math.hypot(a.x - b.x, a.y - b.y);

    const handScale = Math.max(0.075, dist(wrist, lm[9]));
    const rawPinchDist = dist(thumbTip, indexTip) / handScale;
    this.smoothedPinchDist += (rawPinchDist - this.smoothedPinchDist) * 0.38;
    const pinchDist = this.smoothedPinchDist;

    const indexExtended = dist(wrist, indexTip) > dist(wrist, indexPip) * 1.07;
    const middleExtended = dist(wrist, middleTip) > dist(wrist, middlePip) * 1.07;
    const ringExtended = dist(wrist, ringTip) > dist(wrist, ringPip) * 1.07;
    const pinkyExtended = dist(wrist, pinkyTip) > dist(wrist, pinkyPip) * 1.07;

    // Average fingertip openness normalized by palm size (smoothed to remove landmark jitter)
    const rawAvgTipDist =
      (dist(wrist, indexTip) +
        dist(wrist, middleTip) +
        dist(wrist, ringTip) +
        dist(wrist, pinkyTip)) /
      (4 * handScale);
    this.smoothedAvgTipDist += (rawAvgTipDist - this.smoothedAvgTipDist) * 0.36;
    const avgTipDist = this.smoothedAvgTipDist;

    const extendedCount =
      Number(indexExtended) +
      Number(middleExtended) +
      Number(ringExtended) +
      Number(pinkyExtended);

    // Mirrored palm X in [-1, 1]
    const palmX = (0.5 - lm[9].x) * 2;

    // 1. Pinch / OK gesture to open photo:
    // Require clear thumb+index pinch while NOT curling into a fist (prevents false popups during fist closing)
    const indexHeldOut = dist(wrist, indexTip) > dist(wrist, indexMcp) * 1.26;
    const pinchThreshold = this.stableGesture === 'pinch' ? 0.5 : 0.41;
    const otherFingersOpen = middleExtended || ringExtended || pinkyExtended;
    const isPinch =
      pinchDist < pinchThreshold &&
      (otherFingersOpen || (indexHeldOut && avgTipDist > 1.32));

    if (isPinch) {
      return { gesture: 'pinch', palmX, isPinchVisual: true };
    }

    // 2. Open Palm (spread fingers) -> Nebula explosion + rotate
    const openThreshold = this.stableGesture === 'open_palm' ? 1.54 : 1.66;
    if (extendedCount >= 4 || (extendedCount >= 3 && avgTipDist > openThreshold)) {
      return { gesture: 'open_palm', palmX, isPinchVisual: false };
    }

    // 3. Closed Fist -> Smoothly gather back into Christmas Tree
    const fistThreshold = this.stableGesture === 'fist' ? 1.38 : 1.26;
    if (extendedCount <= 1 || avgTipDist < fistThreshold) {
      return { gesture: 'fist', palmX, isPinchVisual: false };
    }

    // In-between transition frame: hold previous stable gesture to eliminate flicker
    return { gesture: this.stableGesture === 'pinch' ? 'none' : this.stableGesture, palmX, isPinchVisual: false };
  }

  private drawPreview(landmarks: NormalizedLandmark[] | null, isPinchVisual: boolean) {
    const canvas = this.previewCanvas;
    const video = this.video;
    if (!canvas || !video) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Mirror webcam feed
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.globalAlpha = 0.72;
    ctx.drawImage(video, 0, 0, w, h);
    ctx.globalAlpha = 1;

    if (landmarks) {
      // Single batched path for all skeleton bones (eliminates 21 per-segment canvas flushes)
      ctx.strokeStyle = 'rgba(232, 199, 123, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const p1 = landmarks[a];
        const p2 = landmarks[b];
        ctx.moveTo(p1.x * w, p1.y * h);
        ctx.lineTo(p2.x * w, p2.y * h);
      }
      ctx.stroke();

      ctx.fillStyle = '#fff5d6';
      ctx.beginPath();
      for (const pt of landmarks) {
        const px = pt.x * w;
        const py = pt.y * h;
        ctx.moveTo(px + 2.2, py);
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      }
      ctx.fill();

      // Highlight pinch contact ring when grabbing a photo
      if (isPinchVisual) {
        const t = landmarks[4];
        const idx = landmarks[8];
        const mx = ((t.x + idx.x) * 0.5) * w;
        const my = ((t.y + idx.y) * 0.5) * h;
        ctx.strokeStyle = '#ffdf85';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(mx, my, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private loop = () => {
    if (!this.running || !this.video || !this.landmarker) return;

    const now = performance.now();
    // Pace MediaPipe inference at ~13.3Hz (75ms) on 160x120 frames so it never stalls the 60fps WebGL loop
    const elapsedMs = now - this.lastInferenceTime;
    if (
      elapsedMs >= 75 &&
      this.video.readyState >= 2 &&
      this.video.currentTime !== this.lastVideoTime
    ) {
      const dtSec = this.lastInferenceTime > 0 ? Math.min(Math.max(elapsedMs / 1000, 0.04), 0.25) : 0.075;
      this.lastInferenceTime = now;
      this.lastVideoTime = this.video.currentTime;
      const result = this.landmarker.detectForVideo(this.video, now);
      const hand = result.landmarks && result.landmarks[0] ? result.landmarks[0] : null;

      if (hand) {
        const { gesture, palmX, isPinchVisual } = this.classifyHand(hand);
        this.drawPreview(hand, isPinchVisual);

        // Time-normalized smoothed horizontal palm angular velocity (eliminates sawtooth rotation stutter)
        if (this.smoothedPalmX === null) {
          this.smoothedPalmX = palmX;
          this.prevSmoothedPalmX = palmX;
        } else {
          this.smoothedPalmX += (palmX - this.smoothedPalmX) * 0.42;
        }

        if (gesture === 'open_palm' && this.stableGesture === 'open_palm' && this.prevSmoothedPalmX !== null) {
          const rawVel = (this.smoothedPalmX - this.prevSmoothedPalmX) / dtSec;
          this.smoothedVelX = this.smoothedVelX * 0.56 + rawVel * 0.44;
          const cleanVel = Math.abs(this.smoothedVelX) > 0.035 ? this.smoothedVelX : 0;
          this.callbacks.onPalmMove(cleanVel);
        } else if (Math.abs(this.smoothedVelX) > 0.001) {
          this.smoothedVelX = 0;
          this.callbacks.onPalmMove(0);
        }
        this.prevSmoothedPalmX = this.smoothedPalmX;

        if (gesture === this.pendingGesture) {
          this.pendingFrames += 1;
        } else {
          this.pendingGesture = gesture;
          this.pendingFrames = 1;
        }

        // Responsive confirmation tuned for ~13.3Hz (~150-225ms): fast release from pinch, zero bounce
        const leavingPinch = this.stableGesture === 'pinch' && gesture !== 'pinch';
        const requiredFrames = gesture === 'pinch' ? 3 : 2;
        const cooldownMs = gesture === 'pinch' ? 460 : leavingPinch ? 160 : 240;
        if (
          this.pendingFrames >= requiredFrames &&
          this.stableGesture !== gesture &&
          now - this.lastTriggerTime >= cooldownMs
        ) {
          this.stableGesture = gesture;
          this.lastTriggerTime = now;
          this.callbacks.onGestureChange(gesture, palmX);
        }
      } else {
        this.drawPreview(null, false);
        this.smoothedPalmX = null;
        this.prevSmoothedPalmX = null;
        if (Math.abs(this.smoothedVelX) > 0.001) {
          this.smoothedVelX = 0;
          this.callbacks.onPalmMove(0);
        }
        if (this.stableGesture !== 'none') {
          this.stableGesture = 'none';
          this.callbacks.onGestureChange('none', 0);
        }
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  public stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.stableGesture = 'none';
    this.pendingGesture = 'none';
    this.pendingFrames = 0;
    this.smoothedPalmX = null;
    this.prevSmoothedPalmX = null;
    this.smoothedVelX = 0;
  }
}
