import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from "next/font/google";

// Scoped to Connect 4 only (see connect_4_smooth_redesign.html reference) so
// GARAM's own pages keep their existing Geist typography untouched.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  weight: ["600", "700", "800"],
  subsets: ["latin"],
});

const dmSans = DM_Sans({
  variable: "--font-dmsans",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

const jbMono = JetBrains_Mono({
  variable: "--font-jbmono",
  weight: ["600"],
  subsets: ["latin"],
});

export default function Connect4Layout({ children }: { children: React.ReactNode }) {
  return <div className={`${jakarta.variable} ${dmSans.variable} ${jbMono.variable} contents`}>{children}</div>;
}
