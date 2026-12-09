-- GymView: exercise library, workouts and their sets.
-- Everything here is private to one person: nobody else, family included, can read it.
-- Weights are stored in kilograms and distances in meters; the app converts to the
-- viewer's unit (profiles.weight_unit) for display.

alter table public.profiles
  add column weight_unit text not null default 'lb' check (weight_unit in ('lb', 'kg'));

create type public.exercise_kind as enum ('strength', 'bodyweight', 'cardio', 'timed');

-- Built-in exercises have owner_id null; custom ones belong to their creator.
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  name text not null check (length(name) between 1 and 120),
  muscle_group text not null default 'Other' check (length(muscle_group) between 1 and 40),
  equipment text check (length(equipment) <= 40),
  kind public.exercise_kind not null default 'strength',
  notes text check (length(notes) <= 2000),
  owner_id uuid default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((key is null) = (owner_id is not null))
);
create index exercises_owner_idx on public.exercises (owner_id);

-- One gym session. item_id links it to a Planner item when it is put on the calendar.
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default 'Workout' check (length(title) between 1 and 120),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  notes text check (length(notes) <= 4000),
  item_id uuid references public.items (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create index workouts_user_started_idx on public.workouts (user_id, started_at desc);
create index workouts_item_idx on public.workouts (item_id);

create trigger workouts_touch before update on public.workouts
  for each row execute function private.touch_updated_at();

-- Each row is one set. `position` orders exercises within the workout; `set_number`
-- orders sets within an exercise.
create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  position smallint not null default 0,
  set_number smallint not null default 1 check (set_number between 1 and 100),
  reps smallint check (reps between 0 and 1000),
  weight_kg numeric(7, 2) check (weight_kg between 0 and 2000),
  duration_sec integer check (duration_sec between 0 and 86400),
  distance_m numeric(9, 1) check (distance_m between 0 and 1000000),
  rpe numeric(3, 1) check (rpe between 1 and 10),
  is_warmup boolean not null default false,
  done boolean not null default true,
  created_at timestamptz not null default now()
);
create index workout_sets_workout_idx on public.workout_sets (workout_id);
create index workout_sets_exercise_idx on public.workout_sets (user_id, exercise_id);

-- Owner checks without recursive policies.
create function private.owns_workout(wid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workouts w where w.id = wid and w.user_id = (select auth.uid()));
$$;

create function private.can_use_exercise(eid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.exercises e
    where e.id = eid and (e.owner_id is null or e.owner_id = (select auth.uid()))
  );
$$;

revoke execute on function private.owns_workout(uuid) from public, anon;
revoke execute on function private.can_use_exercise(uuid) from public, anon;
grant execute on function private.owns_workout(uuid) to authenticated;
grant execute on function private.can_use_exercise(uuid) to authenticated;

alter table public.exercises enable row level security;
alter table public.workouts enable row level security;
alter table public.workout_sets enable row level security;

-- exercises: built-ins for everyone signed in, custom ones for their owner only
create policy "read built-in or own exercises" on public.exercises for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy "create own exercises" on public.exercises for insert to authenticated
  with check (owner_id = (select auth.uid()) and key is null);
create policy "update own exercises" on public.exercises for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and key is null);
create policy "delete own exercises" on public.exercises for delete to authenticated
  using (owner_id = (select auth.uid()));

-- workouts: owner only. A linked Planner item must be one the owner can edit.
create policy "own workouts" on public.workouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (item_id is null or private.can_edit_item(item_id)));

-- workout_sets: owner only, inside their own workout, using an exercise they can see
create policy "own sets" on public.workout_sets for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and private.owns_workout(workout_id)
    and private.can_use_exercise(exercise_id)
  );

-- ---------------------------------------------------------------------------
-- Built-in exercise library
-- ---------------------------------------------------------------------------
insert into public.exercises (key, name, muscle_group, equipment, kind, owner_id) values
  ('bench_press',          'Bench Press',            'Chest',     'Barbell',    'strength',   null),
  ('incline_bench_press',  'Incline Bench Press',    'Chest',     'Barbell',    'strength',   null),
  ('db_bench_press',       'Dumbbell Bench Press',   'Chest',     'Dumbbell',   'strength',   null),
  ('db_fly',               'Dumbbell Fly',           'Chest',     'Dumbbell',   'strength',   null),
  ('cable_crossover',      'Cable Crossover',        'Chest',     'Cable',      'strength',   null),
  ('push_up',              'Push-up',                'Chest',     'Bodyweight', 'bodyweight', null),
  ('dip',                  'Dip',                    'Chest',     'Bodyweight', 'bodyweight', null),
  ('deadlift',             'Deadlift',               'Back',      'Barbell',    'strength',   null),
  ('barbell_row',          'Barbell Row',            'Back',      'Barbell',    'strength',   null),
  ('db_row',               'Dumbbell Row',           'Back',      'Dumbbell',   'strength',   null),
  ('lat_pulldown',         'Lat Pulldown',           'Back',      'Cable',      'strength',   null),
  ('seated_cable_row',     'Seated Cable Row',       'Back',      'Cable',      'strength',   null),
  ('pull_up',              'Pull-up',                'Back',      'Bodyweight', 'bodyweight', null),
  ('chin_up',              'Chin-up',                'Back',      'Bodyweight', 'bodyweight', null),
  ('overhead_press',       'Overhead Press',         'Shoulders', 'Barbell',    'strength',   null),
  ('db_shoulder_press',    'Dumbbell Shoulder Press','Shoulders', 'Dumbbell',   'strength',   null),
  ('lateral_raise',        'Lateral Raise',          'Shoulders', 'Dumbbell',   'strength',   null),
  ('face_pull',            'Face Pull',              'Shoulders', 'Cable',      'strength',   null),
  ('rear_delt_fly',        'Rear Delt Fly',          'Shoulders', 'Dumbbell',   'strength',   null),
  ('barbell_curl',         'Barbell Curl',           'Arms',      'Barbell',    'strength',   null),
  ('db_curl',              'Dumbbell Curl',          'Arms',      'Dumbbell',   'strength',   null),
  ('hammer_curl',          'Hammer Curl',            'Arms',      'Dumbbell',   'strength',   null),
  ('tricep_pushdown',      'Tricep Pushdown',        'Arms',      'Cable',      'strength',   null),
  ('skull_crusher',        'Skull Crusher',          'Arms',      'Barbell',    'strength',   null),
  ('overhead_tricep_ext',  'Overhead Tricep Extension','Arms',    'Dumbbell',   'strength',   null),
  ('back_squat',           'Back Squat',             'Legs',      'Barbell',    'strength',   null),
  ('front_squat',          'Front Squat',            'Legs',      'Barbell',    'strength',   null),
  ('romanian_deadlift',    'Romanian Deadlift',      'Legs',      'Barbell',    'strength',   null),
  ('leg_press',            'Leg Press',              'Legs',      'Machine',    'strength',   null),
  ('lunge',                'Lunge',                  'Legs',      'Dumbbell',   'strength',   null),
  ('bulgarian_split_squat','Bulgarian Split Squat',  'Legs',      'Dumbbell',   'strength',   null),
  ('leg_extension',        'Leg Extension',          'Legs',      'Machine',    'strength',   null),
  ('leg_curl',             'Leg Curl',               'Legs',      'Machine',    'strength',   null),
  ('hip_thrust',           'Hip Thrust',             'Legs',      'Barbell',    'strength',   null),
  ('calf_raise',           'Calf Raise',             'Legs',      'Machine',    'strength',   null),
  ('plank',                'Plank',                  'Core',      'Bodyweight', 'timed',      null),
  ('crunch',               'Crunch',                 'Core',      'Bodyweight', 'bodyweight', null),
  ('hanging_leg_raise',    'Hanging Leg Raise',      'Core',      'Bodyweight', 'bodyweight', null),
  ('cable_crunch',         'Cable Crunch',           'Core',      'Cable',      'strength',   null),
  ('russian_twist',        'Russian Twist',          'Core',      'Bodyweight', 'bodyweight', null),
  ('running',              'Running',                'Cardio',    null,         'cardio',     null),
  ('treadmill',            'Treadmill',              'Cardio',    'Machine',    'cardio',     null),
  ('cycling',              'Cycling',                'Cardio',    'Machine',    'cardio',     null),
  ('rowing',               'Rowing Machine',         'Cardio',    'Machine',    'cardio',     null),
  ('elliptical',           'Elliptical',             'Cardio',    'Machine',    'cardio',     null),
  ('stair_climber',        'Stair Climber',          'Cardio',    'Machine',    'timed',      null),
  ('jump_rope',            'Jump Rope',              'Cardio',    null,         'timed',      null),
  ('walking',              'Walking',                'Cardio',    null,         'cardio',     null);
