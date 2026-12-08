import React from 'react';
import type { Metadata } from 'next';
import { Paint } from './Paint';

export const metadata: Metadata = {
  title: 'Paint',
  description: 'One shared 1920×1080 canvas. Everyone paints on it, live.',
};

export default function Page() {
  return <Paint />;
}
