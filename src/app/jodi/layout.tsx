import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from "next/font/google";

// Scoped to Jodi only, same reasoning and font choices as Connect 4's own
// scoped layout (src/app/c4/layout.tsx) -- keeps GARAM's own Geist typography
// untouched everywhere else.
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

export default function JodiLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Card icons render as ligatures from this variable icon font -- see JodiIcons.tsx. */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
      />
      <div className={`${jakarta.variable} ${dmSans.variable} ${jbMono.variable} contents`}>{children}</div>
    </>
  );
}
