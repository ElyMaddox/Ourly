import { router } from "expo-router";

/** Open a workout in the editor screen. */
export const openWorkout = (id: string) => router.push({ pathname: "/gym/workout", params: { id } });
