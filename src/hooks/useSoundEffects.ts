import { useCallback, useRef } from "react";

type SoundType = "success" | "error" | "notification" | "click";

export function useSoundEffects() {
  const audioContextRef = useRef<AudioContext | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  }, []);

  const playTone = useCallback((frequency: number, duration: number, type: OscillatorType = "sine", volume: number = 0.3) => {
    try {
      const audioContext = getAudioContext();
      
      // Resume context if suspended (required for some browsers)
      if (audioContext.state === "suspended") {
        audioContext.resume();
      }

      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);

      // Envelope for smoother sound
      gainNode.gain.setValueAtTime(0, audioContext.currentTime);
      gainNode.gain.linearRampToValueAtTime(volume, audioContext.currentTime + 0.01);
      gainNode.gain.linearRampToValueAtTime(0, audioContext.currentTime + duration);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn("Failed to play sound:", error);
    }
  }, [getAudioContext]);

  const playSuccess = useCallback(() => {
    // Pleasant ascending chime
    const audioContext = getAudioContext();
    if (audioContext.state === "suspended") {
      audioContext.resume();
    }

    // Play two notes in sequence
    setTimeout(() => playTone(523.25, 0.15, "sine", 0.2), 0);     // C5
    setTimeout(() => playTone(659.25, 0.15, "sine", 0.2), 100);   // E5
    setTimeout(() => playTone(783.99, 0.25, "sine", 0.25), 200);  // G5
  }, [playTone, getAudioContext]);

  const playError = useCallback(() => {
    // Descending warning tone
    const audioContext = getAudioContext();
    if (audioContext.state === "suspended") {
      audioContext.resume();
    }

    setTimeout(() => playTone(440, 0.15, "square", 0.15), 0);     // A4
    setTimeout(() => playTone(349.23, 0.2, "square", 0.15), 150); // F4
  }, [playTone, getAudioContext]);

  const playNotification = useCallback(() => {
    // Simple notification ping
    playTone(880, 0.1, "sine", 0.2);  // A5
    setTimeout(() => playTone(1108.73, 0.15, "sine", 0.15), 100); // C#6
  }, [playTone]);

  const playClick = useCallback(() => {
    // Quick click sound
    playTone(1000, 0.05, "sine", 0.1);
  }, [playTone]);

  const playSound = useCallback((type: SoundType) => {
    switch (type) {
      case "success":
        playSuccess();
        break;
      case "error":
        playError();
        break;
      case "notification":
        playNotification();
        break;
      case "click":
        playClick();
        break;
    }
  }, [playSuccess, playError, playNotification, playClick]);

  return {
    playSound,
    playSuccess,
    playError,
    playNotification,
    playClick,
  };
}
