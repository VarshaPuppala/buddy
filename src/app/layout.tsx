import type { Metadata } from "next";
import Script from "next/script";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Buddy — Free Multimodal AI Assistant, Voice, Image & 10s Video Studio",
  description:
    "Your personal open-source AI companion combining Claude-level writing & reasoning, Gemini-style multimodal creativity, Astra live voice, free image generation, and 10-second AI video synthesis.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#080a10] text-slate-100 font-sans selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
        {/* Free keyless browser AI fallback SDK */}
        <Script src="https://js.puter.com/v2/" strategy="afterInteractive" />
      </body>
    </html>
  );
}
