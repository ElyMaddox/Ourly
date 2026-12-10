import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** The current time, refreshed every minute and when the app comes back to the front. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    const sub = AppState.addEventListener("change", (s) => s === "active" && setNow(new Date()));
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);
  return now;
}
