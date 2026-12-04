import * as xb from 'xrblocks';

/**
 * Ensures touch gestures on mobile screens work seamlessly with XR Blocks'
 * SimulatorUserMode (`MouseController`):
 * 1. Handles touch `pointerdown` events even when browsers report `buttons === 0`.
 * 2. Defers `callSelectEnd()` by one engine frame when `pointerup` occurs in the
 *    same frame as `pointerdown`, preventing quick finger taps from being dropped
 *    before `Interaction.update()` samples `selected === true`.
 */
export class SimulatorTouchBridge {
  private domElement?: HTMLElement;
  private mouseController?: xb.MouseController;
  private originalCallSelectEnd?: () => void;
  private attached = false;

  private seenSelectedInUpdate = false;
  private pendingDeferredEnd = false;
  private freezeOrientationFrames = 0;

  get shouldFreezeCameraOrientation(): boolean {
    return this.pendingDeferredEnd || this.freezeOrientationFrames > 0;
  }

  attach(simulator?: xb.Simulator): void {
    if (this.attached) return;
    const dom = xb.core.renderer?.domElement;
    const mouse = xb.core.input.mouseController;
    if (!dom || !mouse || !simulator) return;

    this.domElement = dom;
    this.mouseController = mouse;
    this.seenSelectedInUpdate = false;
    this.pendingDeferredEnd = false;
    this.freezeOrientationFrames = 0;

    const boundOriginal = mouse.callSelectEnd.bind(mouse);
    this.originalCallSelectEnd = boundOriginal;

    mouse.callSelectEnd = () => {
      if (mouse.userData.selected && !this.seenSelectedInUpdate) {
        this.pendingDeferredEnd = true;
        this.freezeOrientationFrames = 3;
        return;
      }
      boundOriginal();
    };

    dom.addEventListener('pointerdown', this.onPointerDownCapture, true);
    dom.addEventListener('pointerdown', this.onPointerDownBubble, false);
    this.attached = true;
  }

  detach(): void {
    if (!this.attached) return;
    if (this.domElement) {
      this.domElement.removeEventListener(
        'pointerdown',
        this.onPointerDownCapture,
        true
      );
      this.domElement.removeEventListener(
        'pointerdown',
        this.onPointerDownBubble,
        false
      );
    }
    if (this.mouseController && this.originalCallSelectEnd) {
      this.mouseController.callSelectEnd = this.originalCallSelectEnd;
    }
    this.domElement = undefined;
    this.mouseController = undefined;
    this.originalCallSelectEnd = undefined;
    this.seenSelectedInUpdate = false;
    this.pendingDeferredEnd = false;
    this.freezeOrientationFrames = 0;
    this.attached = false;
  }

  /**
   * Called each frame inside `Script.update()`, which runs immediately BEFORE
   * `Interaction.update()` samples `input.getFrame()`.
   */
  beforeInteractionUpdate(): void {
    if (!this.attached || !this.mouseController) return;

    if (this.freezeOrientationFrames > 0) {
      this.freezeOrientationFrames--;
    }

    if (this.pendingDeferredEnd && this.seenSelectedInUpdate) {
      this.pendingDeferredEnd = false;
      this.seenSelectedInUpdate = false;
      this.originalCallSelectEnd?.();
      return;
    }

    if (this.mouseController.userData.selected) {
      this.seenSelectedInUpdate = true;
    } else {
      this.seenSelectedInUpdate = false;
    }
  }

  private onPointerDownCapture = (event: PointerEvent): void => {
    if (!this.isUserSimulatorActive()) return;
    if (event.isPrimary === false) return;
    if (event.pointerType !== 'touch' && event.button !== 0) return;

    // Flush any leftover deferred release before starting a new touch
    if (this.pendingDeferredEnd) {
      this.pendingDeferredEnd = false;
      this.seenSelectedInUpdate = false;
      this.originalCallSelectEnd?.();
    }
    this.seenSelectedInUpdate = false;
  };

  private onPointerDownBubble = (event: PointerEvent): void => {
    if (!this.isUserSimulatorActive() || !this.mouseController) return;
    if (event.isPrimary === false) return;
    if (event.pointerType !== 'touch') return;

    // Some mobile browsers fire touch `pointerdown` with `buttons === 0`, which
    // causes SimulatorUserMode.onPointerDown (`if (event.buttons & 1)`) to skip it.
    if (!this.mouseController.userData.selected) {
      this.mouseController.updateMousePositionFromEvent(event);
      this.mouseController.callSelectStart();
      this.seenSelectedInUpdate = false;
    }
  };

  private isUserSimulatorActive(): boolean {
    const sim = xb.core.simulator;
    return Boolean(
      xb.core.simulatorRunning &&
        sim &&
        sim.controls.enabled &&
        sim.controls.simulatorMode === xb.SimulatorMode.USER
    );
  }
}
