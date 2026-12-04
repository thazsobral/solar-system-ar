interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    mobile?: boolean;
  };
}

/**
 * Reliably distinguishes mobile/tablet touch-first devices from desktop browsers.
 */
export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;

  const uaData = (navigator as NavigatorWithUAData).userAgentData;
  if (typeof uaData?.mobile === 'boolean') {
    return uaData.mobile;
  }

  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(navigator.userAgent)) {
    return true;
  }

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      return true;
    }
    if (
      navigator.maxTouchPoints > 1 &&
      window.matchMedia('(pointer: coarse)').matches
    ) {
      return true;
    }
  }

  return false;
}
