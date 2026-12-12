import { useState, useEffect, useCallback } from 'react';

// A draggable split, as a percentage of the modal ([data-modal-ref]).
// axis "x": the size is the left part's width (the handle follows the pointer from the left edge).
// axis "y": the size is the bottom part's height (the handle follows the pointer from the bottom edge).
// With storageKey the size is remembered in localStorage between previews.
const readStored = (storageKey, fallback, min, max) => {
  if (!storageKey) return fallback;
  try {
    const value = parseFloat(window.localStorage.getItem(storageKey));
    return value >= min && value <= max ? value : fallback;
  } catch (e) {
    return fallback;
  }
};

export const useResizeHandle = (initialSize = 55, { axis = 'x', min = 20, max = 80, storageKey = null } = {}) => {
  const [size, setSize] = useState(() => readStored(storageKey, initialSize, min, max));
  const [isResizing, setIsResizing] = useState(false);

  const handleMouseDown = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const handleMouseMove = useCallback((e, modalRef) => {
    if (!isResizing || !modalRef.current) return;
    const rect = modalRef.current.getBoundingClientRect();
    const newSize = axis === 'y'
      ? ((rect.bottom - e.clientY) / rect.height) * 100
      : ((e.clientX - rect.left) / rect.width) * 100;
    if (newSize >= min && newSize <= max) {
      setSize(newSize);
    }
  }, [isResizing, axis, min, max]);

  const handleMouseUp = useCallback(() => {
    setIsResizing(false);
  }, []);

  useEffect(() => {
    if (isResizing) {
      const moveHandler = (e) => handleMouseMove(e, { current: document.querySelector('[data-modal-ref]') });

      document.addEventListener('mousemove', moveHandler);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = axis === 'y' ? 'ns-resize' : 'ew-resize';
      document.body.style.userSelect = 'none';

      return () => {
        document.removeEventListener('mousemove', moveHandler);
        document.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
    }
  }, [isResizing, handleMouseMove, handleMouseUp, axis]);

  // Remember the size once a drag ends
  useEffect(() => {
    if (isResizing || !storageKey) return;
    try { window.localStorage.setItem(storageKey, String(Math.round(size))); } catch (e) { /* private mode */ }
  }, [isResizing, size, storageKey]);

  return {
    size,
    leftWidth: size,   // the name the horizontal split used
    isResizing,
    handleMouseDown
  };
};
