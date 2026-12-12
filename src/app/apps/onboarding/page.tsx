import type { Metadata } from "next";
import { OnboardingApp } from "@/components/onboarding/OnboardingApp";

export const metadata: Metadata = {
  title: "Onboarding — tell me about you",
  description:
    "The chat that gets your record right: say anything about yourself and see exactly which profile and which folder it will be saved to before it is written.",
};

export default function OnboardingPage() {
  return <OnboardingApp />;
}
