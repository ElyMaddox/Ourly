import { redirect } from "next/navigation";

/** To-dos now live beside the calendar; keep old links working. */
export default function TodosPage() {
  redirect("/calendar");
}
