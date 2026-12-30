import { config } from "../config";
import { phone } from "../device";
import { domain } from "../names";

/**
 * Counts visits and rounds, on the live site only. No cookies, no names, nothing stored in
 * the browser. The game never waits for it and does not notice when it is blocked.
 */

const { key, host, after } = config.stats;
const counting = !!key && [domain, `www.${domain}`].includes(window.location.hostname);

type Details = Record<string, string | number | boolean | null>;
type Send = (event: string, details: Details, at: Date) => void;

const early: Parameters<Send>[] = [];
let send: Send = (...event) => void early.push(event);
export const count = (event: string, details: Details = {}) => {
  if (counting) send(event, details, new Date());
};

/** Without cookies PostHog leaves out the country. Cloudflare knows it, two letters, at every address it serves. */
async function country() {
  try {
    const answer = await fetch("/cdn-cgi/trace", { signal: AbortSignal.timeout(2000) });
    return (await answer.text()).match(/^loc=([A-Z]{2})$/m)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function connect() {
  const [{ default: posthog }, from] = await Promise.all([import("posthog-js/dist/module.slim"), country()]);
  posthog.init(key, {
    api_host: host,
    defaults: "2026-08-30",
    cookieless_mode: "always",
    person_profiles: "never",
    // Only the events below.
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    disable_surveys: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    // One by one: they are few, and the page may close at any time.
    request_batching: false,
  });
  posthog.register({ phone, ...(from && { $geoip_country_code: from }) });
  send = (event, details, timestamp) => void posthog.capture(event, details, { timestamp });
  for (const event of early.splice(0)) send(...event);
}

/** Once, when the page opens. The game loads first. */
export function countVisit(playable: boolean) {
  if (!counting) return;
  count("$pageview");
  if (!playable) count("game_unsupported");
  setTimeout(() => void connect().catch(() => {}), after * 1000);
}
