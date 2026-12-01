import { useCallback, useEffect, useRef, useState } from "react";
import type { Frame } from "../lib/types";

export type Speed = 0.5 | 1 | 2;

/** Drives a continuous frame position with requestAnimationFrame, honouring each frame's duration. */
export function usePlayback(frames: Frame[]) {
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const pos = useRef(0);
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const fs = framesRef.current;
      const last = fs.length - 1;
      const dt = Math.max(0, Math.min(now - prev, 100));
      prev = now;
      const idx = Math.min(Math.floor(pos.current), Math.max(last - 1, 0));
      const duration = fs[idx]?.duration_ms ?? 1000;
      let next = pos.current + (dt * speedRef.current) / duration;
      if (next >= last) {
        next = last;
        setPlaying(false);
      }
      pos.current = next;
      setPosition(next);
      if (next < last) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const seek = useCallback((p: number) => {
    const last = Math.max(framesRef.current.length - 1, 0);
    pos.current = Math.max(0, Math.min(last, p));
    setPosition(pos.current);
  }, []);

  const play = useCallback(() => {
    const last = framesRef.current.length - 1;
    if (last < 1) return;
    if (pos.current >= last) seek(0);
    setPlaying(true);
  }, [seek]);

  const pause = useCallback(() => {
    setPlaying(false);
  }, []);

  return { position, playing, speed, setSpeed, play, pause, seek };
}
