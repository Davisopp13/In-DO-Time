import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeWatcher } from "@/components/ThemeWatcher";

export const metadata: Metadata = {
  title: "In DO Time",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "In DO Time",
    statusBarStyle: "default",
  },
  description: "Private project dashboard",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9eff8" },
    { media: "(prefers-color-scheme: dark)", color: "#132138" },
  ],
};

const themeScript = `(function () {
  try {
    var savedTheme = localStorage.getItem('theme');
    if (savedTheme && savedTheme !== 'system') return;
    var hour = new Date().getHours();
    var isNight = hour >= 22 || hour < 6;
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var shouldUseDark = isNight || prefersDark;
    var html = document.documentElement;
    html.classList.toggle('dark', shouldUseDark);
    html.style.colorScheme = shouldUseDark ? 'dark' : 'light';
  } catch (_) {}
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          id="init-time-aware-theme"
          dangerouslySetInnerHTML={{ __html: themeScript }}
        />
      </head>
      <body className="antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ThemeWatcher />
          <div className="min-h-screen">
            <main className="mx-auto max-w-7xl px-3 py-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:py-8 lg:px-8">
              {children}
            </main>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
