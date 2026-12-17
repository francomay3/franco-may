'use client';

import { useEffect, useRef, useState } from 'react';
import {
  IconCloudRain,
  IconRipple,
  IconPropeller,
  IconWaveSine,
  IconWaveSquare,
  IconWaveSawTool,
  IconPlayerPlayFilled,
  IconPlayerPauseFilled,
  IconPlayerStopFilled,
} from '@tabler/icons-react';
import styles from './player.module.css';

const sounds = [
  ['rain', 'Lluvia', IconCloudRain],
  ['sea', 'Olas', IconRipple],
  ['fan', 'Ventilador', IconPropeller],
  ['white', 'Blanco', IconWaveSquare],
  ['pink', 'Rosa', IconWaveSawTool],
  ['brown', 'Marrón', IconWaveSine],
] as const;
const durations = [1, 5, 10, 20, 30, 45, 60, 90, 120, 240, 480];

function clock(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .slice(seconds >= 3600 ? 0 : 1)
    .map(n => String(n).padStart(2, '0'))
    .join(':');
}

async function track(
  sound: string,
  minutes: number,
  fade: number,
  signal: AbortSignal
) {
  const [loop, end] = await Promise.all(
    ['loop', fade].map(async name => {
      const response = await fetch(`/ruido/${sound}/${name}.mp3`, { signal });
      if (!response.ok) {
        throw new Error('Audio unavailable');
      }
      return response.blob();
    })
  );
  // Independent CBR MP3 frames, 24 ms each. Both cuts land on frame boundaries.
  // Reuse the same 60-second Blob so long sessions need only two downloads.
  const steady = minutes * 60 - fade;
  const parts = Array<Blob>(Math.floor(steady / 60)).fill(loop);
  if (steady % 60) {
    parts.push(loop.slice(0, (loop.size * (steady % 60)) / 60));
  }
  return new Blob([...parts, end], { type: 'audio/mpeg' });
}

export default function Player() {
  const [choice, choose] = useState(0);
  const [minutes, setMinutes] = useState(30);
  const [sound, label] = sounds[choice];
  const fade = Math.min(300, minutes * 18);
  return (
    <main className={styles.page} lang="es">
      <div className={styles.panel}>
        <header>
          <svg viewBox="0 0 400 112" aria-hidden="true">
            <defs>
              <mask id="moon">
                <circle cx="200" cy="51" r="31" fill="white" />
                <circle cx="214" cy="39" r="28" fill="black" />
              </mask>
              <linearGradient id="mist">
                <stop stopColor="#282748" stopOpacity="0" />
                <stop offset=".5" stopColor="#7570af" />
                <stop offset="1" stopColor="#282748" stopOpacity="0" />
              </linearGradient>
            </defs>
            <circle cx="200" cy="51" r="32" fill="#ffe1aa" mask="url(#moon)" />
            {[
              [88, 57],
              [139, 24],
              [238, 29],
              [299, 62],
              [262, 54],
              [150, 65],
              [117, 45],
              [317, 35],
              [208, 11],
            ].map(([x, y], i) => (
              <path
                key={x}
                transform={`translate(${x} ${y}) scale(${i % 3 === 0 ? 1 : 0.48})`}
                fill="#ffe6bf"
                d="M0 -6 Q0 0 5 0 Q0 0 0 6 Q0 0 -5 0 Q0 0 0 -6"
              />
            ))}
            <path
              fill="url(#mist)"
              opacity=".55"
              d="M0 88 Q80 42 160 79 T330 73 L400 95 H0Z"
            />
            <path
              fill="url(#mist)"
              d="M0 96 Q52 66 124 90 C200 115 243 38 400 98 Q210 115 0 96"
            />
          </svg>
          <h1>Sonidos para dormir</h1>
        </header>
        <fieldset>
          <legend>Sonido</legend>
          <div className={styles.grid}>
            {sounds.map(([id, name, Icon], i) => (
              <button
                type="button"
                key={id}
                aria-pressed={choice === i}
                onClick={() => choose(i)}
              >
                <Icon size={27} stroke={1.5} />
                {name}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Duración
          <select
            value={minutes}
            onChange={event => setMinutes(Number(event.target.value))}
          >
            {durations.map(m => (
              <option key={m} value={m}>
                {m % 60 === 0 ? `${m / 60} h` : `${m} min`}
              </option>
            ))}
          </select>
        </label>
        <p>El volumen baja gradualmente durante los últimos {clock(fade)}.</p>
        <Session key={sound + minutes} {...{ sound, label, minutes, fade }} />
        <small>
          Empezá con el volumen bajo. Podés bloquear la pantalla después de
          darle play.
        </small>
        <small>
          <a
            href="/ruido/creditos.txt"
            target="_blank"
            rel="noopener noreferrer"
          >
            Créditos de las grabaciones
          </a>
        </small>
      </div>
    </main>
  );
}

function Session({
  sound,
  label,
  minutes,
  fade,
}: {
  sound: string;
  label: string;
  minutes: number;
  fade: number;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'playing' | 'error'
  >('loading');
  const [elapsed, setElapsed] = useState(0);
  const [retry, setRetry] = useState(0);
  const playing = status === 'playing';
  useEffect(() => {
    const element = audio.current!;
    const controller = new AbortController();
    let url: string;
    track(sound, minutes, fade, controller.signal)
      .then(blob => {
        if (controller.signal.aborted) {
          return;
        }
        url = URL.createObjectURL(blob);
        element.src = url;
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatus('error');
        }
      });
    return () => {
      controller.abort();
      element.pause();
      element.removeAttribute('src');
      element.load();
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [minutes, sound, fade, retry]);
  function toggle() {
    const element = audio.current!;
    if (status === 'error') {
      setStatus('loading');
      setRetry(n => n + 1);
      return;
    }
    if (playing) {
      element.pause();
    } else {
      element.play().catch(error => {
        if (error.name !== 'AbortError') {
          setStatus('error');
        }
      });
    }
  }
  function stop() {
    audio.current!.pause();
    audio.current!.currentTime = 0;
    setElapsed(0);
  }
  return (
    <>
      {/* Ambient sounds have no speech. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        preload="metadata"
        onPlay={() => {
          setStatus('playing');
          if ('mediaSession' in navigator) {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: label,
              artist: 'Sonidos para dormir',
            });
          }
        }}
        onPause={() => setStatus(s => (s === 'playing' ? 'ready' : s))}
        onEnded={stop}
        onError={() => setStatus('error')}
        onTimeUpdate={e => setElapsed(Math.floor(e.currentTarget.currentTime))}
      />
      <div className={styles.controls}>
        <button type="button" disabled={status === 'loading'} onClick={toggle}>
          {playing ? <IconPlayerPauseFilled /> : <IconPlayerPlayFilled />}
          {status === 'error'
            ? 'Reintentar'
            : status === 'loading'
              ? 'Preparando…'
              : playing
                ? 'Pausar'
                : elapsed
                  ? 'Continuar'
                  : 'Reproducir'}
          <span>{clock(Math.max(0, minutes * 60 - elapsed))}</span>
        </button>
        {(playing || elapsed > 0) && (
          <button type="button" aria-label="Detener" onClick={stop}>
            <IconPlayerStopFilled />
          </button>
        )}
      </div>
      {status === 'error' && (
        <p role="alert">No se pudo reproducir el sonido.</p>
      )}
    </>
  );
}
