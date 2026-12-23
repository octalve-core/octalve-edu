// Cross-tab sign-out. Signing out in one tab must sign out every open tab of
// this app — on a shared school computer, another tab left showing a signed-in
// dashboard is a real privacy problem. BroadcastChannel is same-origin only.

const CHANNEL_NAME = "octalve-auth";
// Which tab a message came from. A BroadcastChannel also delivers to the other
// channel objects of the SENDING tab, and the tab where the person chose to
// sign out must not take its own message for somebody else's: it goes to the
// plain /login, the others to a /login that remembers their page. Not a secret,
// so Math.random() is enough (randomUUID() does not exist on a plain-http site).
const TAB_ID = Math.random().toString(36).slice(2);

export function broadcastSignOut(): void {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.postMessage({ type: "signed-out", from: TAB_ID });
  channel.close();
}

/// Calls `onSignOut` when another tab signs out. Returns a cleanup function.
export function onSignOutElsewhere(onSignOut: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event) => {
    if (event.data?.type === "signed-out" && event.data.from !== TAB_ID) onSignOut();
  };
  return () => channel.close();
}
