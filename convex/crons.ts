import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// AI coach nudges for AI subscribers whose nudge time has come (see notifications.ts).
crons.interval("coach nudges", { minutes: 15 }, internal.notifications.dispatchDue, {});

// Messages from the crew (check-ins, questions, banter) whose time has come (see companions.ts).
crons.interval("crew messages", { minutes: 15 }, internal.companions.dispatchOutreach, {});

// Forget free Aura card uses older than their 7-day window (see freeAura.ts).
crons.daily("free aura cleanup", { hourUTC: 3, minuteUTC: 30 }, internal.freeAura.cleanup, {});

export default crons;
