import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

const HEX_CHARS = '0123456789abcdef';

/**
 * Scramble-decode a target 64-char SHA-256 hex digest over ~350ms.
 * Respects prefers-reduced-motion.
 */
export function useHashScramble(targetHash, durationMs = 350) {
  const shouldReduceMotion = useReducedMotion();
  const [displayed, setDisplayed] = useState(targetHash || '');

  useEffect(() => {
    if (!targetHash) {
      setDisplayed('');
      return undefined;
    }

    if (shouldReduceMotion) {
      setDisplayed(targetHash);
      return undefined;
    }

    let frameId = 0;
    const start = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const locked = Math.floor(progress * targetHash.length);
      let next = '';
      for (let i = 0; i < targetHash.length; i += 1) {
        next +=
          i < locked
            ? targetHash[i]
            : HEX_CHARS[Math.floor(Math.random() * 16)];
      }
      setDisplayed(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayed(targetHash);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [targetHash, durationMs, shouldReduceMotion]);

  return displayed || targetHash || '';
}
