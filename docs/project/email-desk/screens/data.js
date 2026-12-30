// The example desk every direction is drawn with. Fifteen addresses, because the
// owner said "i have like 15 emails" — a mockup drawn with three is a lie about
// the problem. Purposes are the owner's own words.
window.DESK = [
  { a:"joshua@gmail.com",            l:"Personal",            p:"Personal",        who:"Joshua",           junk:"heavy",    jn:3, logins:["Apple ID","Netflix"], takes:"Family and friends · doctors, school, appointments", never:"Signups · newsletters" },
  { a:"info@northsideprints.com",     l:"Northside front door", p:"Business",        who:"Northside Prints", junk:"some",     jn:2, logins:["Square","Google Business"], takes:"Clients · suppliers and quotes · invoices", never:"Personal mail · your own signups" },
  { a:"orders@northsideprints.com",   l:"Northside orders",     p:"Business",        who:"Northside Prints", junk:"clean",    jn:1, logins:["Shopify"], takes:"Orders and job tickets only", never:"Anything a person expects a reply to", alias:true },
  { a:"josh.banking@proton.me",       l:"Banking",              p:"Banking",         who:"Joshua",           junk:"clean",    jn:0, logins:["Chase","Cash App"], takes:"Bank and card statements · tax letters · payouts", never:"ANY signup · shopping · newsletters", critical:true },
  { a:"jtrades.fx@gmail.com",         l:"Trading",              p:"Trading",         who:"Joshua",           junk:"drowning", jn:4, logins:["Coinexx","MT4 licence"], takes:"Brokers · prop firms · withdrawal alerts", never:"Signal groups · newsletters · shopping", critical:true, flag:"drowning in junk on a money address" },
  { a:"foodchannel.tv@gmail.com",     l:"Food channel",         p:"Channel",         who:"Food channel",     junk:"some",     jn:2, logins:["YouTube","CapCut"], takes:"Platform mail · brand deals · strikes and policy", never:"Personal mail · another channel's mail" },
  { a:"gamingclips.yt@gmail.com",     l:"Gaming channel",       p:"Channel",         who:"Gaming channel",   junk:"heavy",    jn:3, logins:["YouTube","Discord"], takes:"Platform mail · sponsors · comments", never:"Personal mail · banking" },
  { a:"storagedump01@gmail.com",      l:"Storage 1",            p:"Storage",         who:"Joshua",           junk:"clean",    jn:0, logins:["Google Drive"], takes:"Drive space · big file shares · quota warnings", never:"Anything that needs answering" },
  { a:"storagedump02@gmail.com",      l:"Storage 2",            p:"Storage",         who:"Joshua",           junk:"clean",    jn:0, logins:["Google Drive"], takes:"Overflow Drive space", never:"Anything that needs answering", alias:true },
  { a:"shopdeliveries@gmail.com",     l:"Shopping",             p:"Shopping",        who:"Joshua",           junk:"heavy",    jn:3, logins:["Amazon","eBay"], takes:"Orders · tracking · returns", never:"Banking · anything a person writes" },
  { a:"signups.joshua@gmail.com",     l:"Signups",              p:"Logins",          who:"Joshua",           junk:"heavy",    jn:3, logins:["38 tools"], takes:"App and website signups · verify codes", never:"Banking · trading · real people" },
  { a:"junkdrawer25@gmail.com",       l:"Junk drawer",          p:"Spam catcher",    who:"Joshua",           junk:"drowning", jn:4, logins:["—"], takes:"Anything you must type an address into once", never:"Anything you would miss" },
  { a:"legal.docs@proton.me",         l:"Legal & official",     p:"Legal",           who:"Joshua",           junk:"clean",    jn:0, logins:["State licence portal"], takes:"Licences · insurance · landlord and council", never:"Signups · newsletters", critical:true },
  { a:"dev.builds@gmail.com",         l:"Dev & builds",         p:"Dev",             who:"Joshua",           junk:"some",     jn:2, logins:["GitHub","Cloudflare","Vercel"], takes:"Deploys · API notices · error alerts", never:"Personal mail · banking" },
  { a:"jm.social@outlook.com",        l:"Social",               p:"Social",          who:"Joshua",           junk:"heavy",    jn:3, logins:["Instagram","Snapchat"], takes:"Social accounts and their notifications", never:"Banking · business · anything a client sees" },
];
window.PURPOSES = ["Not sorted yet","Personal","Business","Banking","Trading","Channel","Storage","Shopping","Logins","Social","Legal","Dev","Spam catcher"];

// The storage drives (owner, 2026-12-30): one already full of photos and files,
// one the website's Drive backup is filling now, and no third one lined up yet.
// One file, one drive — the next backup skips what Overflow 01 already holds.
window.DRIVES = [
  { a:"storagedump01@gmail.com", name:"Overflow 01 · Photos", cat:"Photos", state:"Full", order:1, used:15.0, limit:15, pct:100,
    holds:["Phone photos 2019–2023","Old phone videos"], last:"2025-08-02", lastFrom:"typed by hand", files:4812, site:false },
  { a:"storagedump02@gmail.com", name:"Overflow 02 · Videos & files", cat:"Videos & files", state:"Filling", order:2, used:9.2, limit:15, pct:61,
    holds:["Food channel raw footage","Website backups"], last:"2026-12-28", lastFrom:"the website's backup", files:1240, site:true },
];
window.STORAGE = {
  next: null,                       // nothing lined up after Overflow 02 — the page should say so and offer "Add the next drive"
  twoDrives: { files:3, wastedGb:1.4, example:"beach-2021.jpg is in Overflow 01 and Overflow 02" },
  skipped: { files:212, note:"Last backup left 212 files alone because Overflow 01 already has them" },
};
