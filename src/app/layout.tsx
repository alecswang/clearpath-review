import type { Metadata } from "next";
import { Public_Sans, Source_Serif_4 } from "next/font/google";
import { Toaster } from "sonner";
import { TopBar } from "@/features/shell/top-bar";
import { TourProvider } from "@/features/tour/tour";
import { getCurrentUser } from "@/lib/session";
import "./globals.css";

const publicSans = Public_Sans({ variable: "--font-public-sans", subsets: ["latin"] });
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "ClearPath Review", template: "%s · ClearPath Review" },
  description: "Review marketing for compliance faster, with the evidence and the rule beside every decision.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  return (
    <html lang="en" className={`${publicSans.variable} ${sourceSerif.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <TourProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
          >
            Skip to content
          </a>
          {user && <TopBar user={user} />}
          <main id="main" className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-6 sm:px-6">
            {children}
          </main>
        </TourProvider>
        {/* An open dialog turns off clicks on everything else, but a message's button still has to work. */}
        <Toaster className="pointer-events-auto" position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
