import { ImageResponse } from "next/og";
import { BrandMark } from "@/lib/brandMark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iPhone "Add to Home Screen" icon. iOS rounds the corners itself. */
export default function AppleIcon() {
  return new ImageResponse(<BrandMark size={180} rounded={false} />, size);
}
