import { useCallback, useEffect, useRef, useState } from 'react';

interface UseVideoPlayerOptions {
  videoKey: string;
  initialDuration: number | null;
}

export function useVideoPlayer({ videoKey, initialDuration }: UseVideoPlayerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMediaReady, setIsMediaReady] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(initialDuration ?? 0);
  const [playbackRate, setPlaybackRateState] = useState<number>(1);

  useEffect(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    setIsMediaReady(false);
    setMediaError(null);
    setCurrentTime(0);
    setDuration(initialDuration ?? 0);
    setPlaybackRateState(1);
    const element = videoRef.current;
    if (element && element.readyState >= 2) {
      setIsMediaReady(true);
    }
    // Only reset playback when switching to a different video clip
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoKey]);

  useEffect(() => {
    if (initialDuration !== null && initialDuration > 0) {
      setDuration((prev) => (prev > 0 ? prev : initialDuration));
    }
  }, [initialDuration]);

  // Smooth 60fps playhead updates while playing (instead of ~4fps timeupdate events)
  useEffect(() => {
    if (!isPlaying) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    const tick = () => {
      const element = videoRef.current;
      if (element && !element.paused) {
        setCurrentTime(element.currentTime);
        rafIdRef.current = requestAnimationFrame(tick);
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isPlaying]);

  const seekTo = useCallback(
    (seconds: number) => {
      const element = videoRef.current;
      const maxTime =
        element && Number.isFinite(element.duration) && element.duration > 0
          ? element.duration
          : duration;
      const clamped = Math.max(0, maxTime > 0 ? Math.min(seconds, maxTime) : seconds);

      setCurrentTime(clamped);
      if (element) {
        element.currentTime = clamped;
      }
    },
    [duration],
  );

  const pause = useCallback(() => {
    const element = videoRef.current;
    if (element && !element.paused) {
      element.pause();
    }
  }, []);

  const togglePlay = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;

    if (element.paused) {
      setMediaError(null);
      void element.play().catch((err: unknown) => {
        if (err instanceof Error && err.name !== 'AbortError') {
          setMediaError('Unable to play this video clip in your browser.');
        }
      });
    } else {
      element.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    element.muted = !element.muted;
    setIsMuted(element.muted);
  }, []);

  const stepBy = useCallback(
    (deltaSeconds: number) => {
      const element = videoRef.current;
      const baseTime = element ? element.currentTime : currentTime;
      seekTo(baseTime + deltaSeconds);
    },
    [currentTime, seekTo],
  );

  const setPlaybackRate = useCallback((rate: number) => {
    setPlaybackRateState(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepBy(-2);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepBy(2);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay, stepBy]);

  const handleLoadedMetadata = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;
    if (Number.isFinite(element.duration) && element.duration > 0) {
      setDuration(element.duration);
    }
    element.playbackRate = playbackRate;
    setMediaError(null);
  }, [playbackRate]);

  const handleTimeUpdate = useCallback(() => {
    const element = videoRef.current;
    if (element && element.paused) {
      setCurrentTime(element.currentTime);
    }
  }, []);

  return {
    videoRef,
    isPlaying,
    isBuffering,
    isMediaReady,
    isMuted,
    mediaError,
    currentTime,
    duration,
    playbackRate,
    pause,
    togglePlay,
    toggleMute,
    seekTo,
    stepBy,
    setPlaybackRate,
    bindVideoEvents: {
      onLoadedMetadata: handleLoadedMetadata,
      onLoadedData: () => {
        setIsMediaReady(true);
        setIsBuffering(false);
      },
      onTimeUpdate: handleTimeUpdate,
      onPlay: () => {
        setIsPlaying(true);
        setIsBuffering(false);
      },
      onPause: () => {
        setIsPlaying(false);
        setIsBuffering(false);
      },
      onEnded: () => {
        setIsPlaying(false);
        setIsBuffering(false);
      },
      onWaiting: () => setIsBuffering(true),
      onCanPlay: () => {
        setIsMediaReady(true);
        setIsBuffering(false);
      },
      onSeeking: () => setIsBuffering(true),
      onSeeked: () => setIsBuffering(false),
      onError: () => {
        setIsPlaying(false);
        setIsBuffering(false);
        setIsMediaReady(true);
        setMediaError('Failed to load video stream. Try refreshing the page.');
      },
    },
  };
}
