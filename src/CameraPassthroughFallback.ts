import * as THREE from 'three';
import * as xb from 'xrblocks';

export {isMobileDevice} from './devicePlatform.ts';

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

const ZEE = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const Q0 = new THREE.Quaternion();
const TMP_EULER = new THREE.Euler();
const TMP_QUAT = new THREE.Quaternion();
const TMP_FWD = new THREE.Vector3();

export interface CameraPassthroughOptions {
  onFirstOrientation?: () => void;
  onDoubleTapEmptySpace?: () => void;
}

export class CameraPassthroughFallback {
  private videoElement?: HTMLVideoElement;
  private mediaStream?: MediaStream;

  private active = false;
  private enabling = false;
  private freezeOrientation = false;
  private prevSimulatorVisible = true;
  private prevRenderDepthPass = true;
  private prevBackground: THREE.Color | THREE.Texture | null = null;
  private prevSimSceneBeforeRender?: THREE.Scene['onBeforeRender'];
  private readonly prevClearColor = new THREE.Color(0x000000);
  private prevClearAlpha = 1;

  private styledTarget?: HTMLElement;
  private prevTargetPosition = '';
  private prevTargetInset = '';
  private prevTargetZIndex = '';
  private prevTargetBackground = '';
  private prevDomBackground = '';

  private onFirstOrientation?: () => void;
  private onDoubleTapEmptySpace?: () => void;

  // Device orientation state
  private orientationListenerAttached = false;
  private gestureMotionUnlockAttached = false;
  private pendingMotionPermission = false;
  private hasOrientationReading = false;
  private orientationCalibrated = false;
  private orientationSamples = 0;
  private orientationStartTime = 0;
  private readonly deviceQuat = new THREE.Quaternion();
  private readonly headingOffsetQuat = new THREE.Quaternion();
  private readonly touchOffsetEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly touchYawQuat = new THREE.Quaternion();
  private readonly touchPitchQuat = new THREE.Quaternion();
  private readonly baseCameraQuat = new THREE.Quaternion();

  // Touch / drag look & double-tap recenter state
  private draggingLook = false;
  private emptyTapCandidate = false;
  private downPointerX = 0;
  private downPointerY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastEmptyTapTime = 0;
  private listenersAttached = false;

  constructor(options: CameraPassthroughOptions = {}) {
    this.onFirstOrientation = options.onFirstOrientation;
    this.onDoubleTapEmptySpace = options.onDoubleTapEmptySpace;
  }

  get isActive(): boolean {
    return this.active;
  }

  get isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    );
  }

  setFreezeOrientation(frozen: boolean): void {
    this.freezeOrientation = frozen;
  }

  async enable(options: {requestMotionPermission?: boolean} = {}): Promise<boolean> {
    if (this.active) return true;
    if (this.enabling || !this.isSupported) return false;
    this.enabling = true;

    try {
      const stream = await this.requestCameraStream();
      if (!stream) return false;

      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('muted', '');
      // Render live camera directly beneath the transparent WebGL canvas
      video.style.position = 'fixed';
      video.style.inset = '0';
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.objectFit = 'cover';
      video.style.pointerEvents = 'none';
      video.style.zIndex = '0';
      video.style.background = '#000';
      video.srcObject = stream;
      document.body.appendChild(video);

      await new Promise<void>((resolve, reject) => {
        if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
          resolve();
          return;
        }
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const onError = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('Falha ao iniciar o stream de vídeo da câmera.'));
        };
        const timer = window.setTimeout(finish, 1500);
        const cleanup = () => {
          window.clearTimeout(timer);
          video.removeEventListener('loadedmetadata', finish);
          video.removeEventListener('canplay', finish);
          video.removeEventListener('error', onError);
        };
        video.addEventListener('loadedmetadata', finish);
        video.addEventListener('canplay', finish);
        video.addEventListener('error', onError);
        void video.play().catch(() => {
          // Some browsers resolve play after metadata arrives
        });
      });

      await video.play().catch(() => {});

      this.mediaStream = stream;
      this.videoElement = video;

      this.applyCanvasLayering();

      const scene = xb.core.scene;
      this.prevBackground = scene.background;
      scene.background = null;

      const renderer = xb.core.renderer;
      if (renderer instanceof THREE.WebGLRenderer) {
        renderer.getClearColor(this.prevClearColor);
        this.prevClearAlpha = renderer.getClearAlpha();
      }

      const simulator = xb.core.simulator;
      if (simulator) {
        this.prevSimulatorVisible = simulator.simulatorScene.visible;
        this.prevRenderDepthPass = simulator.renderDepthPass;
        this.prevSimSceneBeforeRender = simulator.simulatorScene.onBeforeRender;
        simulator.simulatorScene.visible = false;
        simulator.renderDepthPass = false;
        // Clear the default framebuffer to transparent black so <video> shows through
        simulator.simulatorScene.onBeforeRender = (activeRenderer) => {
          if (activeRenderer instanceof THREE.WebGLRenderer) {
            activeRenderer.setClearColor(0x000000, 0);
            activeRenderer.clear(true, true, false);
          }
        };
      }

      this.baseCameraQuat.copy(xb.core.camera.quaternion);
      this.touchOffsetEuler.set(0, 0, 0, 'YXZ');
      this.hasOrientationReading = false;
      this.orientationCalibrated = false;
      this.orientationSamples = 0;
      this.orientationStartTime = performance.now();

      this.active = true;
      this.attachInputListeners();
      await this.tryEnableDeviceOrientation(
        Boolean(options.requestMotionPermission)
      );
      return true;
    } catch (error) {
      console.warn('Camera passthrough fallback unavailable:', error);
      this.restoreCanvasLayering();
      this.cleanupStream();
      return false;
    } finally {
      this.enabling = false;
    }
  }

  disable(): void {
    if (!this.active) {
      this.cleanupStream();
      return;
    }

    this.active = false;
    this.draggingLook = false;
    this.emptyTapCandidate = false;
    this.freezeOrientation = false;
    this.detachInputListeners();
    this.detachOrientationListener();
    this.detachGestureMotionUnlock();

    const scene = xb.core.scene;
    if (scene.background === null) {
      scene.background = this.prevBackground;
    }
    this.prevBackground = null;

    const renderer = xb.core.renderer;
    if (renderer instanceof THREE.WebGLRenderer) {
      renderer.setClearColor(this.prevClearColor, this.prevClearAlpha);
    }

    const simulator = xb.core.simulator;
    if (simulator) {
      simulator.simulatorScene.visible = this.prevSimulatorVisible;
      simulator.renderDepthPass = this.prevRenderDepthPass;
      if (this.prevSimSceneBeforeRender) {
        simulator.simulatorScene.onBeforeRender = this.prevSimSceneBeforeRender;
      } else {
        simulator.simulatorScene.onBeforeRender = () => {};
      }
      this.prevSimSceneBeforeRender = undefined;
    }

    this.restoreCanvasLayering();
    this.cleanupStream();
  }

  onEmptySpaceSelectStart(): void {
    if (!this.active) return;
    this.draggingLook = true;
    this.emptyTapCandidate = true;
  }

  update(): void {
    if (!this.active) return;
    if (
      this.videoElement &&
      this.videoElement.paused &&
      this.mediaStream?.active
    ) {
      void this.videoElement.play().catch(() => {});
    }
    if (!this.freezeOrientation) {
      this.applyCameraOrientation();
    }
  }

  dispose(): void {
    this.disable();
  }

  private applyCanvasLayering(): void {
    const dom = xb.core.renderer?.domElement;
    if (!dom) return;
    const target =
      dom.parentElement && dom.parentElement !== document.body
        ? dom.parentElement
        : dom;
    this.styledTarget = target;
    this.prevTargetPosition = target.style.position;
    this.prevTargetInset = target.style.inset;
    this.prevTargetZIndex = target.style.zIndex;
    this.prevTargetBackground = target.style.background;
    this.prevDomBackground = dom.style.background;

    target.style.position = 'fixed';
    target.style.inset = '0';
    target.style.zIndex = '1';
    target.style.background = 'transparent';
    dom.style.background = 'transparent';
  }

  private restoreCanvasLayering(): void {
    const dom = xb.core.renderer?.domElement;
    if (dom) {
      dom.style.background = this.prevDomBackground;
    }
    if (this.styledTarget) {
      this.styledTarget.style.position = this.prevTargetPosition;
      this.styledTarget.style.inset = this.prevTargetInset;
      this.styledTarget.style.zIndex = this.prevTargetZIndex;
      this.styledTarget.style.background = this.prevTargetBackground;
      this.styledTarget = undefined;
    }
  }

  private async requestCameraStream(): Promise<MediaStream | null> {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: {ideal: 'environment'},
          width: {ideal: 1280},
          height: {ideal: 720},
        },
        audio: false,
      });
    } catch {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      } catch {
        return null;
      }
    }
  }

  private cleanupStream(): void {
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
      this.videoElement.remove();
      this.videoElement = undefined;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = undefined;
    }
  }

  private async tryEnableDeviceOrientation(
    allowPrompt: boolean
  ): Promise<void> {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return;
    }
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
    if (typeof ctor.requestPermission === 'function') {
      if (!allowPrompt) {
        this.pendingMotionPermission = true;
        this.attachGestureMotionUnlock();
        return;
      }
      try {
        const result = await ctor.requestPermission();
        if (result !== 'granted') return;
        this.pendingMotionPermission = false;
      } catch {
        this.pendingMotionPermission = true;
        this.attachGestureMotionUnlock();
        return;
      }
    }
    this.attachOrientationListener();
  }

  private attachGestureMotionUnlock(): void {
    if (this.gestureMotionUnlockAttached) return;
    window.addEventListener('touchend', this.onGestureUnlockMotion, {
      passive: true,
    });
    window.addEventListener('click', this.onGestureUnlockMotion);
    this.gestureMotionUnlockAttached = true;
  }

  private detachGestureMotionUnlock(): void {
    if (!this.gestureMotionUnlockAttached) return;
    window.removeEventListener('touchend', this.onGestureUnlockMotion);
    window.removeEventListener('click', this.onGestureUnlockMotion);
    this.gestureMotionUnlockAttached = false;
    this.pendingMotionPermission = false;
  }

  private onGestureUnlockMotion = (): void => {
    if (!this.active || !this.pendingMotionPermission) {
      this.detachGestureMotionUnlock();
      return;
    }
    this.detachGestureMotionUnlock();
    void this.tryEnableDeviceOrientation(true);
  };

  private attachOrientationListener(): void {
    if (this.orientationListenerAttached) return;
    window.addEventListener('deviceorientation', this.onDeviceOrientation);
    this.orientationListenerAttached = true;
    this.orientationStartTime = performance.now();
    this.orientationSamples = 0;
  }

  private detachOrientationListener(): void {
    if (!this.orientationListenerAttached) return;
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);
    this.orientationListenerAttached = false;
    this.hasOrientationReading = false;
    this.orientationCalibrated = false;
    this.orientationSamples = 0;
  }

  private onDeviceOrientation = (event: DeviceOrientationEvent): void => {
    if (
      event.alpha === null ||
      event.beta === null ||
      event.gamma === null
    ) {
      return;
    }
    // Skip dummy all-zero sensor frames emitted before sensor fusion settles
    if (
      !this.hasOrientationReading &&
      event.alpha === 0 &&
      event.beta === 0 &&
      event.gamma === 0
    ) {
      return;
    }

    const alpha = THREE.MathUtils.degToRad(event.alpha);
    const beta = THREE.MathUtils.degToRad(event.beta);
    const gamma = THREE.MathUtils.degToRad(event.gamma);
    const screenAngle =
      typeof window.screen?.orientation?.angle === 'number'
        ? THREE.MathUtils.degToRad(window.screen.orientation.angle)
        : 0;

    TMP_EULER.set(beta, alpha, -gamma, 'YXZ');
    TMP_QUAT.setFromEuler(TMP_EULER);
    TMP_QUAT.multiply(Q1);
    TMP_QUAT.multiply(Q0.setFromAxisAngle(ZEE, -screenAngle));

    this.orientationSamples++;
    TMP_FWD.set(0, 0, -1).applyQuaternion(TMP_QUAT);
    const horizLenSq = TMP_FWD.x * TMP_FWD.x + TMP_FWD.z * TMP_FWD.z;

    if (!this.orientationCalibrated) {
      const elapsed = performance.now() - this.orientationStartTime;
      const nonFlat = horizLenSq >= 0.06;
      const settled = this.orientationSamples >= 3 && elapsed >= 120;

      if (nonFlat) {
        const heading = Math.atan2(TMP_FWD.x, -TMP_FWD.z);
        this.headingOffsetQuat.setFromAxisAngle(UP, heading);
        this.hasOrientationReading = true;
        this.deviceQuat.copy(this.headingOffsetQuat).multiply(TMP_QUAT);
        this.applyCameraOrientation();

        if (settled) {
          this.orientationCalibrated = true;
          this.touchOffsetEuler.set(0, 0, 0, 'YXZ');
          this.onFirstOrientation?.();
        }
      }
      return;
    }

    this.deviceQuat.copy(this.headingOffsetQuat).multiply(TMP_QUAT);
  };

  private applyCameraOrientation(): void {
    const camera = xb.core.camera;
    this.touchYawQuat.setFromAxisAngle(UP, this.touchOffsetEuler.y);
    this.touchPitchQuat.setFromAxisAngle(RIGHT, this.touchOffsetEuler.x);

    if (this.hasOrientationReading) {
      camera.quaternion
        .copy(this.touchYawQuat)
        .multiply(this.deviceQuat)
        .multiply(this.touchPitchQuat);
    } else {
      camera.quaternion
        .copy(this.baseCameraQuat)
        .premultiply(this.touchYawQuat)
        .multiply(this.touchPitchQuat);
    }
  }

  private attachInputListeners(): void {
    if (this.listenersAttached) return;
    const dom = xb.core.renderer?.domElement;
    if (!dom) return;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    this.listenersAttached = true;
  }

  private detachInputListeners(): void {
    if (!this.listenersAttached) return;
    const dom = xb.core.renderer?.domElement;
    dom?.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.listenersAttached = false;
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.downPointerX = event.clientX;
    this.downPointerY = event.clientY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.emptyTapCandidate = false;
    if (
      this.videoElement &&
      this.videoElement.paused &&
      this.mediaStream?.active
    ) {
      void this.videoElement.play().catch(() => {});
    }
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.draggingLook) return;
    const dx = event.clientX - this.lastPointerX;
    const dy = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;

    const totalDx = event.clientX - this.downPointerX;
    const totalDy = event.clientY - this.downPointerY;
    if (totalDx * totalDx + totalDy * totalDy > 144) {
      this.emptyTapCandidate = false;
    }

    this.touchOffsetEuler.y -= dx * 0.0045;
    this.touchOffsetEuler.x = THREE.MathUtils.clamp(
      this.touchOffsetEuler.x - dy * 0.0045,
      -Math.PI * 0.42,
      Math.PI * 0.42
    );
  };

  private onPointerUp = (): void => {
    if (this.emptyTapCandidate) {
      const now = performance.now();
      if (now - this.lastEmptyTapTime < 350) {
        this.lastEmptyTapTime = 0;
        this.onDoubleTapEmptySpace?.();
      } else {
        this.lastEmptyTapTime = now;
      }
    }
    this.draggingLook = false;
    this.emptyTapCandidate = false;
  };
}
