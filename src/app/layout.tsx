import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth-context";
import "@/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "GoWord",
  description: "Local-first Bible reading habit app",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
