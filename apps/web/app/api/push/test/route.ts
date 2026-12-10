import { requireUser, route } from "@/lib/server/plaid";
import { sendToUsers } from "@/lib/server/push";

export const dynamic = "force-dynamic";

/** Send a test notification to every device of the signed-in person. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  return sendToUsers([user.id], () => ({
    title: "Ourly reminders are on",
    body: "This is how reminders for your events and to-dos will look.",
    url: "/settings",
    tag: "ourly-test",
  }));
});
