"use client";

import dynamic from "next/dynamic";

/** Create and Director are two big pages behind one address: only the one being opened is downloaded. */
const Create = dynamic(() => import("./create/CinemaCreate").then((m) => m.CinemaCreate));
const Director = dynamic(() => import("./SeedanceStudio").then((m) => m.SeedanceStudio));

export const StudioDoor = ({ director }: { director: boolean }) => (director ? <Director /> : <Create />);
