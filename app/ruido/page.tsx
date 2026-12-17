import Player from './Player';

export const metadata = {
  title: 'Ruido · Sonidos para dormir',
  description: 'Sonidos para dormir con temporizador y apagado gradual.',
  robots: { index: false },
};

export default function Ruido() {
  return <Player />;
}
