import type { Metadata } from "next";
import "./globals.css";
import { StudioProvider } from "@/context/StudioContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Personal Voice Studio — Local Telugu & English Voice Cloning",
  description:
    "Multi-voice long-form Telugu and English speech synthesis workspace powered by SPRING_F5 and Vocos on CPU.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>
        <StudioProvider>
          <AppShell>{children}</AppShell>
        </StudioProvider>
      </body>
    </html>
  );
}
