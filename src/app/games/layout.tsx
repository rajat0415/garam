import { Plus_Jakarta_Sans, DM_Sans } from "next/font/google";

// Scoped to /games only, the same satin-dark palette/fonts as Connect4/Jodi/
// home/leaderboard -- see garam_pick_a_game.html (the page itself) and
// garam_profile_popup.html (ProfilePopup, opened from here) references.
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

export default function GamesLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* The game-card/profile-popup icons render as ligatures from this variable icon font -- see JodiIcons.tsx for the same pattern. */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
      />
      <div className={`${jakarta.variable} ${dmSans.variable} contents`}>{children}</div>
    </>
  );
}
