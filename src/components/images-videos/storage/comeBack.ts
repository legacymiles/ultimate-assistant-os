/** What Google's "no" means, by the code the callback sends back. */
export function comeBack(code: string): { title: string; text: string } {
  switch (code) {
    case "cancelled": return { title: "Google didn't get a yes.", text: "You backed out before the end, so nothing was connected and nothing changed." };
    case "no_permission": return { title: "Google didn't give us a place to save.", text: "The box that lets Shoebox add its own files wasn't ticked. Try again and leave it ticked. It only ever sees files it put there." };
    case "no_refresh": return { title: "That sign-in wouldn't last.", text: "Google let us in for an hour, not for good. Try again and allow access when it asks." };
    case "google_error": return { title: "Google had a hiccup.", text: "It didn't finish connecting. Nothing changed, so it's safe to try again." };
    case "not_set_up": return { title: "Google Drive isn't switched on here yet.", text: "What's needed is written further down this page." };
    default: return { title: "That Drive didn't connect.", text: "Nothing changed, and nothing was lost. Try again in a minute." };
  }
}
