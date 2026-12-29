import { Suspense } from 'react';
import { Flash } from '@/components/client';
import './globals.css';

export const metadata = { title: 'Clubhouse Match Play', description: 'Golf match play scoring' };
export const viewport = { width: 'device-width', initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>
          <Suspense><Flash /></Suspense>
          {children}
        </main>
      </body>
    </html>
  );
}
