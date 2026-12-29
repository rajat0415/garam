export const metadata = {
  title: "Privacy — GARAM",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-xl px-6 py-10 text-sm leading-relaxed text-white/80">
      <h1 className="mb-6 text-2xl font-black text-white">Privacy</h1>

      <p className="mb-4">GARAM is a small group game. This page says plainly what it stores and why.</p>

      <h2 className="mb-2 mt-6 font-bold text-white">What we collect</h2>
      <ul className="mb-4 list-disc space-y-1 pl-5">
        <li>A nickname and a rough area you type in yourself (e.g. a city or neighborhood — never GPS).</li>
        <li>Which group you joined, when, and your hold/pass history within it (for the trail and leaderboard).</li>
        <li>A signed, random identifier in a browser cookie, so the game knows which player you are between visits.</li>
      </ul>

      <h2 className="mb-2 mt-6 font-bold text-white">What we never collect</h2>
      <ul className="mb-4 list-disc space-y-1 pl-5">
        <li>No real names, no login, no phone numbers or contacts.</li>
        <li>No GPS or precise location.</li>
        <li>No outside analytics or tracking scripts — the only metrics are in our own private admin page.</li>
      </ul>

      <h2 className="mb-2 mt-6 font-bold text-white">WhatsApp links</h2>
      <p className="mb-4">
        Pass links are shared through WhatsApp&apos;s own share sheet or a wa.me link. WhatsApp&apos;s link preview
        loads the page to show a thumbnail — that load never starts a hold or changes the core; only an explicit tap
        on &quot;Take it&quot; does.
      </p>

      <h2 className="mb-2 mt-6 font-bold text-white">Deleting your data</h2>
      <p className="mb-4">
        Leaving a group clears your nickname and area immediately. Your past holds stay in the group&apos;s trail and
        leaderboard (so scores and history for everyone else stay correct), but they can no longer be tied to any
        personal detail — your entry becomes anonymous.
      </p>

      <h2 className="mb-2 mt-6 font-bold text-white">Where data lives</h2>
      <p className="mb-4">
        Everything is stored in a single MongoDB Atlas database and read only by this app&apos;s own server code. It
        isn&apos;t sold, shared, or used for anything beyond running the game.
      </p>
    </main>
  );
}
