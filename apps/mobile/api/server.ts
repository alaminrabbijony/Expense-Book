import { addNetworkStateListener } from "expo-network";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

// Expo copies this value into the app when it builds the bundle. It only finds
// the name written exactly like this, so don't shorten or destructure it.
const API_URL = process.env.EXPO_PUBLIC_API_URL;

// Without a limit of our own, a server that never answers keeps us waiting.
const SEND_TIMEOUT_MS = 10_000;

// A check carries no data, so it can give up sooner than a real send.
const CHECK_TIMEOUT_MS = 5_000;

// The rest between two checks. Long while online, because Android now tells us
// when the network changes. The loop is only here to notice a server that
// stopped while the network stayed fine, which Android can't know.
const REST_ONLINE_MS = 30_000;

// Short while offline, so the icon goes away soon after the server is back.
const REST_OFFLINE_MS = 2_000;

/* ─── Are we offline? ──────────────────────────────────────────────────── */

let offline = false;
let checking = false;
let askAgain = false;
let restTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const setOffline = (next: boolean): void => {
  if (offline === next) return;
  offline = next;
  if (__DEV__) console.log(`server status: ${next ? "offline" : "online"}`);
  listeners.forEach((fn) => fn());
};

/*
 * Ask the server "are you there?", rest, and ask again, for as long as
 * something on screen is listening.
 *
 * Calling this during a rest ends the rest and asks right away. Calling it
 * while a check is running does nothing, so there are never two at once.
 */
const check = async (): Promise<void> => {
  if (checking) return;
  checking = true;
  if (restTimer !== null) clearTimeout(restTimer);
  restTimer = null;

  // request() updates the status itself, so a failure needs nothing here.
  await request("/health/live", {}, CHECK_TIMEOUT_MS).catch(() => {});

  checking = false;
  if (listeners.size === 0) return;

  // The network changed while this check was running, so its answer may
  // already be old.
  if (askAgain) {
    askAgain = false;
    void check();
    return;
  }

  restTimer = setTimeout(check, offline ? REST_OFFLINE_MS : REST_ONLINE_MS);
};

/*
 * Android calls this when a network appears or disappears.
 *
 * "None" is certain, so the icon shows at once. "Connected" is not: while a
 * network is dropping, Android can still report the old state (seen on the
 * Pixel 8 emulator). And a network proves nothing about the server. So then
 * we ask the server.
 */
addNetworkStateListener(({ isConnected }) => {
  if (__DEV__) console.log(`network: ${isConnected ? "connected" : "none"}`);
  if (isConnected === false) setOffline(true);

  if (listeners.size === 0) return;
  if (checking) askAgain = true;
  else void check();
});

/*
 * Android sends "focus" when the person comes back to the app. Time has passed
 * since the last check, so don't wait for the rest to end.
 */
AppState.addEventListener("focus", () => {
  if (listeners.size > 0) void check();
});

const subscribe = (fn: () => void): (() => void) => {
  listeners.add(fn);
  void check();
  return () => {
    listeners.delete(fn);
  };
};

/** True while the server can't be reached. Re-renders whoever calls it. */
export const useServerOffline = (): boolean =>
  useSyncExternalStore(subscribe, () => offline);

/* ─── One request ──────────────────────────────────────────────────────── */

/**
 * Every call to the server goes through here, so the offline status is always
 * worked out in one place.
 *
 * Any answer means online, even a 400 or a 500: the server was reached.
 * Throws when there was no answer.
 */
export const request = async (
  path: string,
  options: RequestInit = {},
  timeoutMs: number = SEND_TIMEOUT_MS,
): Promise<Response> => {
  if (!API_URL) throw new Error("EXPO_PUBLIC_API_URL is not set");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });
    setOffline(false);
    return res;
  } catch (err) {
    setOffline(true);
    throw err;
  } finally {
    clearTimeout(timer);
  }
};