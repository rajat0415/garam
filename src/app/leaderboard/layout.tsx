import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from "next/font/google";

// Scoped to the leaderboard only (see garam_leaderboard.html reference), same
// satin-dark palette/fonts as Connect 4, Jodi and home -- keeps GARAM's own
// Geist typography untouched everywhere else.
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

export default function LeaderboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* The trophy/back-arrow icons render as ligatures from this variable icon font -- see JodiIcons.tsx for the same pattern. */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
      />
      <div className={`${jakarta.variable} ${dmSans.variable} ${jbMono.variable} contents`}>{children}</div>
    </>
  );
}
