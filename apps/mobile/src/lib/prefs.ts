/** Small per-device settings (like the website's localStorage), kept in AsyncStorage. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

export function usePref<T>(key: string, initial: T): [T, (v: T) => void, boolean] {
  const [value, setValue] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(`ourly.${key}`)
      .then((raw) => {
        if (live && raw != null) setValue(JSON.parse(raw) as T);
      })
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      void AsyncStorage.setItem(`ourly.${key}`, JSON.stringify(v)).catch(() => {});
    },
    [key],
  );
  return [value, set, loaded];
}
