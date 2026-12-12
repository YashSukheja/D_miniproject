import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Nagar · Sarees, Clothing & Tailoring',
  description: 'Nagar boutique: sarees, ready-made clothing, fabric, tailoring and alterations.',
};

// Applies the saved light/dark theme before the page paints (no flash).
const themeScript = `try{var t=localStorage.getItem('nagar_theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
