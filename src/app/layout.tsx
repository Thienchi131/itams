import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import FlashToast from "./components/FlashToast";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Font chính của giao diện mới — có bộ chữ tiếng Việt.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ITAMS",
  description: "IT Asset Management System",
  // iPhone: "Thêm vào Màn hình chính" dùng tên + icon này và mở toàn màn
  // hình (không thanh địa chỉ). Manifest ở src/app/manifest.ts.
  appleWebApp: {
    capable: true,
    title: "ITAMS",
    statusBarStyle: "default",
  },
  icons: {
    apple: "/icons/apple-touch-icon.png",
  },
  formatDetection: {
    // Không tự biến serial/số máy thành link gọi điện trên iPhone.
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#0F766E",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${jakarta.variable} ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Suspense fallback={null}>
          <FlashToast />
        </Suspense>
      </body>
    </html>
  );
}
