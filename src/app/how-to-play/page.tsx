import Link from "next/link";

export const metadata = { title: "How to play — GARAM" };

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "The core",
    body: [
      "Your group shares one core. It's always in one state: free, held by someone, waiting to be passed, on its way to someone, or just melted.",
      "Nobody — not even the person holding it — knows exactly when it will melt. The heat you see is a hint, not a countdown.",
    ],
  },
  {
    title: "Take it",
    body: [
      "Tap \"Take it\" to start a hold. The moment you do, a secret clock starts: somewhere between 8 and 60 seconds, shorter when the core is hot.",
      "Opening a shared link never takes the core by itself — only an explicit tap does. So you can safely preview a link before deciding.",
    ],
  },
  {
    title: "Hold and let go",
    body: [
      "While you hold it, your points climb fast: points = seconds held, squared, divided by two. The longer you dare to hold, the more it's worth.",
      "Tap LET GO before the secret clock runs out and your points are safe. Wait too long and the core melts — you lose the points from that hold.",
      "Closing the app doesn't stop the clock. The server always knows what really happened.",
    ],
  },
  {
    title: "Pass it on",
    body: [
      "Once you've let go safely, send the core to a friend with a single link — first person to tap \"Take it\" gets it.",
      "Nobody claims it within 2 hours? It comes back to you, hotter, with 1 hour to send it again. After that, it's free for anyone in the group.",
    ],
  },
  {
    title: "Your first hold is practice",
    body: ["The very first time you ever hold the core, it can't melt before 15 seconds, and it always ends safely at 15. No pressure — just get a feel for it."],
  },
  {
    title: "Taking turns",
    body: [
      "You can't take the core again right after passing it — a couple of other people need to hold it first, so it doesn't just bounce between two people.",
    ],
  },
  {
    title: "The streak",
    body: [
      "Your group keeps a streak, day by day. Each day needs a certain number of different people to hold the core before midnight (Asia/Kolkata).",
      "Hit the target and the day count goes up. Miss it, or let the core melt, and the streak resets to Day 1.",
      "Once a week, your group earns a shield: it absorbs exactly one melt without breaking the streak.",
    ],
  },
  {
    title: "Quiet hours",
    body: ["Between 11pm and 7am India time, every clock pauses — links don't expire and holders don't time out overnight."],
  },
];

export default function HowToPlayPage() {
  return (
    <main className="flex-1 flex flex-col items-center px-6 py-16 gap-10 max-w-xl mx-auto">
      <h1 className="text-4xl font-bold">How to play</h1>
      <div className="flex flex-col gap-8 w-full">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h2 className="text-xl font-semibold mb-2 text-orange-400">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="text-white/70 leading-relaxed mb-2">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>
      <Link href="/" className="bg-white/10 rounded-full px-8 py-4 font-semibold">
        Back home
      </Link>
    </main>
  );
}
