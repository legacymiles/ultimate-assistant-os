// The public home page: what the app is, for someone with no account. Google's
// branding check reads it, so the name here must equal the consent screen's.

import Link from "next/link";
import { LegalPage, NAME } from "../legal/LegalPage";

export const metadata = { title: "Ultimate Assistant OS", description: "A personal workspace: an AI assistant, notes, photos and videos, and tools for planning and posting content." };

export default function Page() {
  return (
    <LegalPage title={NAME}>
      <p>
        {NAME} is a personal workspace that puts an AI assistant, your notes, your photos and videos, and your content tools in one place.
      </p>
      <h2>What you can do with it</h2>
      <ul>
        <li>Ask the assistant to answer questions, organise notes and help plan your day.</li>
        <li>Back up notes, photos and videos to your own Google Drive.</li>
        <li>Plan and schedule posts for the social accounts you connect, and see how they do.</li>
        <li>Share a project with a client, collect their notes and get their approval.</li>
      </ul>
      <h2>Why it asks for Google access</h2>
      <ul>
        <li>Signing in uses your Google name, email and picture to create your account.</li>
        <li>Google Drive is optional. The app can reach only the files it creates or the ones you pick, never the rest of your Drive.</li>
        <li>YouTube is optional. It shows your channel&apos;s videos, stats and comments.</li>
      </ul>
      <p>Read the <Link className="text-brand underline" href="/legal">privacy policy</Link> for the details, or <Link className="text-brand underline" href="/login">sign in</Link>.</p>
    </LegalPage>
  );
}
