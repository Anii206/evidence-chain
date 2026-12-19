import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';

export default function AnimatedNumber({ value = 0, decimals = 0, suffix = '' }) {
  const numValue = Number(value) || 0;
  const shouldReduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(numValue);
  const prevRef = useRef(numValue);

  useEffect(() => {
    const from = prevRef.current;
    prevRef.current = numValue;

    if (shouldReduceMotion || from === numValue) {
      setDisplay(numValue);
      return undefined;
    }

    const controls = animate(from, numValue, {
      duration: 0.3,
      ease: 'easeOut',
      onUpdate: (latest) => setDisplay(latest),
    });

    return () => controls.stop();
  }, [numValue, shouldReduceMotion]);

  const formatted =
    decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString();

  return (
    <span>
      {formatted}
      {suffix}
    </span>
  );
}
