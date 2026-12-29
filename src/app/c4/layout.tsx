import { Exo_2, Ubuntu } from "next/font/google";

// Scoped to Connect 4 only (see connect_4_match.html reference) so GARAM's
// own pages keep their existing Geist typography untouched.
const exo2 = Exo_2({
  variable: "--font-exo2",
  weight: ["700", "800"],
  style: ["normal", "italic"],
  subsets: ["latin"],
});

const ubuntu = Ubuntu({
  variable: "--font-ubuntu",
  weight: ["400", "500", "700"],
  subsets: ["latin"],
});

export default function Connect4Layout({ children }: { children: React.ReactNode }) {
  return <div className={`${exo2.variable} ${ubuntu.variable} contents`}>{children}</div>;
}
