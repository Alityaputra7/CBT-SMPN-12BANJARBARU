// Cross-browser Fullscreen API utility with graceful fallback for iOS Safari / sandboxed environments

interface VendorDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  mozFullScreenEnabled?: boolean;
  msFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}

interface VendorHTMLElement extends HTMLElement {
  webkitRequestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

export interface FullscreenAttemptResult {
  entered: boolean;
  supported: boolean;
  fallback: boolean;
}

/**
 * Returns the currently active fullscreen element across standard and vendor-prefixed APIs.
 */
export function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as VendorDocument;
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

/**
 * Checks whether the page is currently in native browser Fullscreen mode.
 */
export function isCurrentlyFullscreen(): boolean {
  return Boolean(getFullscreenElement());
}

/**
 * Checks whether the current browser/device supports the Fullscreen API on documentElement.
 * Note: Older iOS Safari (iPhone) does not expose requestFullscreen on documentElement.
 */
export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as VendorDocument;
  const el = document.documentElement as VendorHTMLElement | null;
  if (!el) return false;

  const hasRequestFn = Boolean(
    typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function' ||
      typeof el.mozRequestFullScreen === 'function' ||
      typeof el.msRequestFullscreen === 'function'
  );
  if (!hasRequestFn) return false;

  if (doc.fullscreenEnabled === false) return false;
  if (doc.webkitFullscreenEnabled === false) return false;
  if (doc.mozFullScreenEnabled === false) return false;
  if (doc.msFullscreenEnabled === false) return false;

  return true;
}

/**
 * Enters browser Fullscreen mode on `document.documentElement` using standard + vendor prefixes
 * (`requestFullscreen`, `webkitRequestFullscreen`, `mozRequestFullScreen`, `msRequestFullscreen`).
 *
 * Must be invoked directly inside a user gesture (`onClick`) for browsers to permit fullscreen.
 * Never throws: falls back gracefully (`fallback: true`) on unsupported devices like older iOS Safari.
 */
export async function enterFullscreen(): Promise<FullscreenAttemptResult> {
  if (typeof document === 'undefined') {
    return { entered: false, supported: false, fallback: true };
  }

  if (isCurrentlyFullscreen()) {
    return { entered: true, supported: true, fallback: false };
  }

  if (!isFullscreenSupported()) {
    return { entered: false, supported: false, fallback: true };
  }

  const el = document.documentElement as VendorHTMLElement;

  try {
    if (typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        // Retry without options for browsers that reject FullscreenOptions
        await el.requestFullscreen();
      }
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      const maybePromise = el.webkitRequestFullscreen();
      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        await maybePromise;
      }
    } else if (typeof el.mozRequestFullScreen === 'function') {
      const maybePromise = el.mozRequestFullScreen();
      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        await maybePromise;
      }
    } else if (typeof el.msRequestFullscreen === 'function') {
      const maybePromise = el.msRequestFullscreen();
      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        await maybePromise;
      }
    } else {
      return { entered: false, supported: false, fallback: true };
    }

    // Brief tick for older webkit implementations that update webkitFullscreenElement asynchronously
    if (!isCurrentlyFullscreen()) {
      await new Promise(resolve => setTimeout(resolve, 60));
    }

    if (isCurrentlyFullscreen()) {
      return { entered: true, supported: true, fallback: false };
    }

    return { entered: false, supported: true, fallback: true };
  } catch {
    // Gracefully fall back (e.g., iOS Safari or restricted iframe) without crashing the app
    return { entered: false, supported: false, fallback: true };
  }
}

/**
 * Safely exits native Fullscreen mode across standard and vendor-prefixed APIs without throwing.
 */
export async function exitFullscreenSafely(): Promise<void> {
  if (typeof document === 'undefined' || !isCurrentlyFullscreen()) return;
  const doc = document as VendorDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    } else if (typeof doc.mozCancelFullScreen === 'function') {
      await doc.mozCancelFullScreen();
    } else if (typeof doc.msExitFullscreen === 'function') {
      await doc.msExitFullscreen();
    }
  } catch {
    // Ignore exit errors cleanly
  }
}

/**
 * Subscribes to standard and vendor-prefixed fullscreen change events
 * (`fullscreenchange`, `webkitfullscreenchange`, `mozfullscreenchange`, `MSFullscreenChange`).
 */
export function addFullscreenChangeListener(handler: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const events = [
    'fullscreenchange',
    'webkitfullscreenchange',
    'mozfullscreenchange',
    'MSFullscreenChange'
  ] as const;

  events.forEach(evt => document.addEventListener(evt, handler));
  return () => {
    events.forEach(evt => document.removeEventListener(evt, handler));
  };
}
