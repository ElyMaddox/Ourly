import { redirect } from "next/navigation";

/** To-dos now live beside the calendar. */
export default function TodosPage() {
  redirect("/calendar?panel=todos");
}
