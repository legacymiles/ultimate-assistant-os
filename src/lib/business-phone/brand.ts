/** The name on every page, and where the site lives. Change the name here and it changes everywhere. */
export const BRAND = "Legacy Line";
export const BASE = "/apps/business-phone";
export const ADMIN = "/apps/business-phone-admin";
/** Where a page lives: to("pricing"), to("dashboard/calls"), to(). */
export const to = (path = "") => (path ? `${BASE}/${path}` : BASE);
export const admin = (path = "") => (path ? `${ADMIN}/${path}` : ADMIN);
