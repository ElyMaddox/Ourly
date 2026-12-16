/** Domain types shared by every frontend. Mirrors the Supabase schema. */

export type UUID = string;

export type WeightUnit = "lb" | "kg";

export interface Profile {
  id: UUID;
  display_name: string;
  avatar_color: string;
  time_zone: string;
  /** 0 = Sunday ... 6 = Saturday */
  week_start: number;
  archive_after_days: number;
  /** Color theme key, see packages/theme. */
  theme: string;
  /** Unit GymView shows weights in; distances follow (lb → miles, kg → km). */
  weight_unit: WeightUnit;
  /** Tab keys this person turned off (see tabs.ts). Unknown keys are ignored. */
  hidden_tabs: string[];
}

export interface Family {
  id: UUID;
  name: string;
  settings: FamilySettings;
  created_by: UUID;
}

export interface FamilySettings {
  calendar_color?: string;
  default_reminder_minutes?: number;
  week_start?: number;
}

export type FamilyRole = "owner" | "member";

export interface FamilyMember {
  family_id: UUID;
  user_id: UUID;
  role: FamilyRole;
}

export type CalendarKind = "personal" | "family";

export interface Calendar {
  id: UUID;
  kind: CalendarKind;
  owner_id: UUID | null;
  family_id: UUID | null;
  name: string;
}

export interface ItemType {
  id: UUID;
  /** Set for built-in types only. */
  key: string | null;
  name: string;
  icon: string | null;
  default_color: string;
  /** null for built-in types. */
  owner_id: UUID | null;
  sort_order: number;
}

export interface UserTypeColor {
  user_id: UUID;
  type_id: UUID;
  color: string;
}

/** 1 = Urgent ... 5 = Someday */
export type UrgencyLevel = 1 | 2 | 3 | 4 | 5;

/** An event or a to-do. Which dates it has decides where it shows. */
export interface Item {
  id: UUID;
  title: string;
  notes: string | null;
  type_id: UUID | null;
  is_task: boolean;
  urgency: UrgencyLevel | null;
  start_at: string | null;
  end_at: string | null;
  all_day: boolean;
  due_at: string | null;
  completed_at: string | null;
  parent_id: UUID | null;
  /** The to-do list it is filed under; null (or missing) = the main list. */
  list_id?: UUID | null;
  /** Hand-set progress for to-dos, 0-100. */
  progress: number;
  rrule: string | null;
  time_zone: string;
  created_by: UUID;
  created_at: string;
  updated_at: string;
}

/** An item plus the calendars it is on and who it is for. */
export interface ItemWithLinks extends Item {
  calendar_ids: UUID[];
  assignee_ids: UUID[];
}

export interface OccurrenceOverride {
  item_id: UUID;
  original_start: string;
  cancelled: boolean;
  title: string | null;
  notes: string | null;
  start_at: string | null;
  end_at: string | null;
  completed_at: string | null;
}

/** One concrete appearance of an item on the calendar. */
export interface Occurrence {
  /** Stable key: item id + original start. */
  key: string;
  item: ItemWithLinks;
  title: string;
  start: Date;
  end: Date;
  /** Start before any "this one" edit; identifies the occurrence in its series. */
  originalStart: Date;
  /** "block" = has a time span, "due" = due marker only. */
  kind: "block" | "due";
  allDay: boolean;
  completedAt: Date | null;
  recurring: boolean;
}
