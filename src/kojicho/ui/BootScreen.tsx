import { useCallback, useEffect, useRef, useState } from 'react';
import { VolumeX } from 'lucide-react';
import { KOJICHO_ASSETS, STUDIO_INFO } from '../core/assets';
import type { BootStage } from '../core/types';

interface BootScreenProps {
  onComplete: () => void;
}

const HOLD_LOGO_MS = 850;
const CREDIT_HOLD_MS = 2600;
const FADE_OUT_MS = 850;
const VIDEO_FALLBACK_START_MS = 3800;

export function BootScreen({ onComplete }: BootScreenProps) {
  const [stage, setStage] = useState<BootStage>('video');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoStarted, setVideoStarted] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const finishBoot = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearTimers();
    setStage('done');
    onComplete();
  }, [clearTimers, onComplete]);

  const enterFadeOut = useCallback(() => {
    clearTimers();
    setStage((prev) => {
      if (prev === 'fade_out' || prev === 'done') return prev;
      return 'fade_out';
    });
    schedule(finishBoot, FADE_OUT_MS);
  }, [clearTimers, finishBoot, schedule]);

  const enterCreditSequence = useCallback(
    (skipHold = false) => {
      clearTimers();
      const video = videoRef.current;
      if (video) {
        video.pause();
      }
      if (skipHold) {
        setStage('credit');
        schedule(enterFadeOut, CREDIT_HOLD_MS);
      } else {
        setStage('hold_logo');
        schedule(() => {
          setStage('credit');
          schedule(enterFadeOut, CREDIT_HOLD_MS);
        }, HOLD_LOGO_MS);
      }
    },
    [clearTimers, enterFadeOut, schedule],
  );

  // Preload static studio logo and avatar images immediately for zero-flash transition
  useEffect(() => {
    const urls = [
      KOJICHO_ASSETS.studioLogoWhite,
      KOJICHO_ASSETS.studioLogoColor,
      KOJICHO_ASSETS.developerAvatar,
    ];
    urls.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  // Direct unmuted video autoplay (works directly in APK WebView with mediaPlaybackRequiresUserGesture=false)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || stage !== 'video') return;

    let cancelled = false;

    const attemptPlay = async () => {
      video.currentTime = 0;
      video.muted = false;
      video.volume = 1.0;
      try {
        await video.play();
        if (!cancelled) {
          setAudioBlocked(false);
          setVideoStarted(true);
        }
      } catch {
        // Strict browser policy blocked unmuted autoplay: fall back silently to muted autoplay
        // without halting on a "Tap to Start" screen.
        if (cancelled) return;
        video.muted = true;
        setAudioBlocked(true);
        try {
          await video.play();
          if (!cancelled) {
            setVideoStarted(true);
          }
        } catch {
          if (!cancelled) {
            setVideoFailed(true);
            enterCreditSequence(false);
          }
        }
      }
    };

    void attemptPlay();

    // Guard in case video decoder stalls without firing error/ended
    const stallTimer = window.setTimeout(() => {
      if (!cancelled && video.readyState < 2 && video.paused) {
        setVideoFailed(true);
        enterCreditSequence(false);
      }
    }, VIDEO_FALLBACK_START_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(stallTimer);
    };
  }, [enterCreditSequence, stage]);

  // Safety cleanup on unmount (prevents stray video audio bleed on rapid transitions)
  useEffect(() => {
    return () => {
      clearTimers();
      const video = videoRef.current;
      if (video) {
        video.pause();
      }
    };
  }, [clearTimers]);

  const handleUnmute = useCallback((e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.volume = 1.0;
    void video.play().catch(() => {});
    setAudioBlocked(false);
  }, []);

  const isLogoShown = stage === 'hold_logo' || stage === 'credit' || stage === 'fade_out';
  const isCreditPhase = stage === 'credit' || stage === 'fade_out';
  const isFadingOut = stage === 'fade_out' || stage === 'done';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black text-[#ece8df] select-none">
      {/* Studio intro video (640x640, 4.93s, direct unmuted autoplay) */}
      {!videoFailed && (
        <div
          className={`absolute inset-0 flex items-center justify-center bg-black transition-opacity duration-300 ${
            stage === 'video' ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <video
            ref={videoRef}
            src={KOJICHO_ASSETS.introVideo}
            poster={KOJICHO_ASSETS.studioLogoWhite}
            autoPlay
            playsInline
            preload="auto"
            disablePictureInPicture
            controlsList="nodownload nofullscreen noremoteplayback"
            onPlay={() => setVideoStarted(true)}
            onEnded={() => enterCreditSequence(false)}
            onError={() => {
              setVideoFailed(true);
              enterCreditSequence(false);
            }}
            className={`aspect-square h-[min(82dvh,82vw)] w-[min(82dvh,82vw)] object-contain transition-opacity duration-200 ${
              videoStarted ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>
      )}

      {/* Hold colour logo -> move up & shrink smoothly -> developer credit */}
      <div
        className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-500 ${
          isLogoShown ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Colour studio lockup matched to video frame size, then shifted up & scaled down */}
        <div
          className={`koji-boot-logo flex items-center justify-center ${
            isCreditPhase ? 'koji-boot-logo-up' : 'koji-boot-logo-center'
          }`}
        >
          <img
            src={KOJICHO_ASSETS.studioLogoColor}
            alt={STUDIO_INFO.studioName}
            draggable={false}
            className="koji-logo-seamless aspect-square h-[min(82dvh,82vw)] w-[min(82dvh,82vw)] object-contain"
          />
        </div>

        {/* Developer credit with local portrait avatar */}
        <div
          className={`absolute inset-x-0 bottom-[max(10dvh,calc(env(safe-area-inset-bottom)+2.25rem))] flex flex-col items-center justify-center gap-3 px-6 transition-all duration-[900ms] ease-out sm:flex-row sm:gap-5 ${
            isCreditPhase
              ? 'translate-y-0 opacity-100 delay-[260ms]'
              : 'translate-y-4 opacity-0'
          }`}
        >
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-[#ece8df]/28 bg-[#0b0d10] shadow-[0_0_24px_rgba(217,62,62,0.18)] sm:h-24 sm:w-24">
            <img
              src={KOJICHO_ASSETS.developerAvatar}
              alt={STUDIO_INFO.developerName}
              draggable={false}
              className="h-full w-full object-cover object-[58%_38%] grayscale contrast-[1.08]"
            />
          </div>
          <div className="text-center sm:text-left">
            <p className="font-mono text-[10px] tracking-[0.28em] text-[#ece8df]/52 uppercase sm:text-[11px]">
              Developed by
            </p>
            <p className="mt-1 font-serif text-xl tracking-[0.1em] text-[#f4f1ea] sm:text-2xl">
              {STUDIO_INFO.developerName}
            </p>
            <div className="mx-auto mt-1.5 h-[2px] w-10 bg-[#d93a3a]/85 sm:mx-0" />
          </div>
        </div>
      </div>

      {/* Discreet unmute button ONLY if the browser strictly blocked unmuted autoplay */}
      {stage === 'video' && audioBlocked && (
        <button
          type="button"
          onClick={handleUnmute}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label="Enable intro audio"
          className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-20 flex min-h-[44px] items-center gap-2 rounded border border-[#ece8df]/20 bg-black/75 px-3 text-[11px] tracking-[0.16em] text-[#ece8df]/80 uppercase transition-colors hover:border-[#d93a3a] hover:text-white"
        >
          <VolumeX className="h-4 w-4 text-[#d93a3a]" />
          <span>Audio</span>
        </button>
      )}

      {/* Final fade-to-black curtain */}
      <div
        className={`pointer-events-none absolute inset-0 z-30 bg-black transition-opacity duration-[850ms] ease-in-out ${
          isFadingOut ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
