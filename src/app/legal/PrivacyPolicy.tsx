// The privacy policy, once. Served at /legal (the address on Google's consent
// screen) and /legal/privacy (the address TikTok and Meta hold).

import { LegalPage, NAME } from "./LegalPage";

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className="text-brand underline" href={href}>{children}</a>
);

export function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy" updated="January 1, 2027">
      <p>
        {NAME} (bighomieai.com) is a personal workspace: an AI assistant, notes, photos and videos, a bills calendar, and tools for planning
        and posting content. This policy covers the whole site. It says what we collect, why, where it is kept, who else handles it, and how to remove it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Your account: when you sign in with Google we receive your name, email address, profile picture and Google account ID.</li>
        <li>What you add: notes, messages to the assistant, photos, videos, files and settings.</li>
        <li>Accounts you choose to connect, such as Google Drive, YouTube, TikTok, Instagram, Facebook or a bank, as described below.</li>
        <li>Technical records: sign-in cookies, and error reports when a page fails.</li>
      </ul>

      <h2>Google user data</h2>
      <p>We ask Google only for what a feature needs, and only when you turn that feature on.</p>
      <ul>
        <li>Sign-in (name, email, picture): used to create your account and recognise you.</li>
        <li>
          Google Drive, files this app creates or you pick (the drive.file permission): used to save your backups, photos and videos to your own
          Drive, to check those copies, to show them back to you and the people you invite, and to import files you select. We cannot see the
          rest of your Drive. We also read your Drive account&apos;s email address and storage space, so you know where files go and when it is full.
        </li>
        <li>
          YouTube, if you connect a channel: used to show your videos, their stats and their comments, and to send the replies you write. YouTube
          features use YouTube API Services; see the <A href="https://www.youtube.com/t/terms">YouTube Terms of Service</A> and
          the <A href="https://policies.google.com/privacy">Google Privacy Policy</A>.
        </li>
      </ul>
      <p>
        {NAME}&apos;s use and transfer of information received from Google APIs to any other app will adhere to
        the <A href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</A>, including the
        Limited Use requirements. We do not use Google user data for advertising, we do not sell it, and we do not use it to train general AI models.
      </p>

      <h2>Social accounts you connect</h2>
      <ul>
        <li>We read your profile basics, your posts and their view, like, comment and share counts, to show your analytics and suggest ideas.</li>
        <li>If you use the message inbox, we read the messages and comments on that account so you can answer them. They are kept on your device.</li>
        <li>We publish only posts you schedule or tell us to post, and send only replies you send.</li>
      </ul>

      <h2>Bank accounts you connect</h2>
      <p>Connecting a bank is optional. We ask you first, and we use what we read only for your bills.</p>
      <ul>
        <li>
          You connect through Plaid or SimpleFIN, and you sign in to your bank with them. We never see or store your bank username or password.
          Plaid handles your information under its <A href="https://plaid.com/legal/">end user privacy policy</A>.
        </li>
        <li>
          We read your account names, the last digits of your account numbers, balances, credit limits, and transactions: the date, amount,
          merchant, category and whether the charge is still pending.
        </li>
        <li>
          We use them to match charges to your bills, so a bill can show as paid, and to check for charges that look wrong. A bill is marked paid
          automatically only if you turned that on for that bill.
        </li>
        <li>Access is read-only. We cannot move money, make payments or change your accounts.</li>
        <li>
          We don&apos;t sell your bank data, use it for advertising, or send your transactions to AI providers. If you ask the assistant about your
          bills, it sees the bill and whether it is paid.
        </li>
        <li>
          You can disconnect a bank at any time in Bills. That deletes its saved access, accounts and transactions from our server straight away.
          Bills already marked paid keep the date and the amount.
        </li>
      </ul>

      <h2>AI features</h2>
      <p>
        When you use an AI feature, the text, pictures or files it needs are sent to an AI provider to produce your answer. That includes a file you
        import from Drive if you ask the assistant to read or organise it. Passwords and access tokens are never sent.
      </p>

      <h2>Who else handles your data</h2>
      <ul>
        <li>Supabase stores accounts and app data, and Cloudflare hosts and delivers the site.</li>
        <li>AI providers process the requests described above.</li>
        <li>Google, TikTok and Meta, when you connect those accounts.</li>
        <li>Plaid or SimpleFIN, when you connect a bank.</li>
        <li>People you invite to something you share see what you shared with them.</li>
      </ul>
      <p>We don&apos;t sell or rent your data or share it with advertisers. We may disclose it if the law requires it.</p>

      <h2>How it is kept safe</h2>
      <p>
        The site uses encrypted connections. Lasting access tokens for connected accounts are stored only on our server,
        and bank access tokens are encrypted before they are saved. Your data is tied to your
        account, and access checks keep other people&apos;s accounts out of it.
      </p>

      <h2>How long we keep it, and deleting it</h2>
      <ul>
        <li>We keep your data while you use the app, until you delete it or ask us to.</li>
        <li>Disconnecting an account in the app deletes its saved access token.</li>
        <li>You can remove Google access at any time at <A href="https://myaccount.google.com/connections">myaccount.google.com/connections</A>.</li>
        <li>Files saved in your own Google Drive stay there until you delete them.</li>
        <li>Ask us to delete your account and data and we will do it within 30 days. See <A href="/legal/data-deletion">Delete your data</A>.</li>
      </ul>

      <h2>Children</h2>
      <p>The service is not meant for children under 13, and we do not knowingly collect their personal information.</p>

      <h2>Changes</h2>
      <p>If this policy changes we will update this page and its date. If we start using Google user data in a new way, we will ask you first.</p>
    </LegalPage>
  );
}
