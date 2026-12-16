// Generated from the Supabase schema (supabase gen types). Regenerate after migrations.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: { PostgrestVersion: "17.1" };
  public: {
    Tables: {
      account_shares: {
        Row: {
          account_id: string;
          created_at: string;
          family_id: string;
          level: string;
        };
        Insert: {
          account_id: string;
          created_at?: string;
          family_id: string;
          level?: string;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          family_id?: string;
          level?: string;
        };
        Relationships: [];
      };
      balance_snapshots: {
        Row: {
          account_id: string;
          current_cents: number | null;
          day: string;
        };
        Insert: {
          account_id: string;
          current_cents?: number | null;
          day: string;
        };
        Update: {
          account_id?: string;
          current_cents?: number | null;
          day?: string;
        };
        Relationships: [];
      };
      account_payments: {
        Row: {
          account_id: string;
          amount_cents: number;
          created_at: string;
          date: string;
          id: string;
          note: string | null;
          user_id: string;
        };
        Insert: {
          account_id: string;
          amount_cents: number;
          created_at?: string;
          date?: string;
          id?: string;
          note?: string | null;
          user_id?: string;
        };
        Update: {
          account_id?: string;
          amount_cents?: number;
          created_at?: string;
          date?: string;
          id?: string;
          note?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      bank_accounts: {
        Row: {
          apr: number | null;
          available_cents: number | null;
          balances_at: string | null;
          connection_id: string | null;
          created_at: string;
          currency: string;
          current_cents: number | null;
          display_name: string | null;
          hidden: boolean;
          id: string;
          lender: string | null;
          limit_cents: number | null;
          manual: boolean;
          mask: string | null;
          name: string;
          official_name: string | null;
          plaid_account_id: string | null;
          subtype: string | null;
          type: string;
          user_id: string;
        };
        Insert: {
          apr?: number | null;
          available_cents?: number | null;
          balances_at?: string | null;
          connection_id?: string | null;
          created_at?: string;
          currency?: string;
          current_cents?: number | null;
          display_name?: string | null;
          hidden?: boolean;
          id?: string;
          lender?: string | null;
          limit_cents?: number | null;
          manual?: boolean;
          mask?: string | null;
          name: string;
          official_name?: string | null;
          plaid_account_id?: string | null;
          subtype?: string | null;
          type: string;
          user_id: string;
        };
        Update: {
          apr?: number | null;
          available_cents?: number | null;
          balances_at?: string | null;
          connection_id?: string | null;
          created_at?: string;
          currency?: string;
          current_cents?: number | null;
          display_name?: string | null;
          hidden?: boolean;
          id?: string;
          lender?: string | null;
          limit_cents?: number | null;
          manual?: boolean;
          mask?: string | null;
          name?: string;
          official_name?: string | null;
          plaid_account_id?: string | null;
          subtype?: string | null;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      bank_connections: {
        Row: {
          created_at: string;
          error_code: string | null;
          id: string;
          institution_id: string | null;
          institution_name: string;
          last_synced_at: string | null;
          plaid_item_id: string;
          status: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          error_code?: string | null;
          id?: string;
          institution_id?: string | null;
          institution_name?: string;
          last_synced_at?: string | null;
          plaid_item_id: string;
          status?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          error_code?: string | null;
          id?: string;
          institution_id?: string | null;
          institution_name?: string;
          last_synced_at?: string | null;
          plaid_item_id?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      budget_categories: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          key: string | null;
          kind: string;
          name: string;
          owner_id: string | null;
          position: number;
        };
        Insert: {
          color?: string;
          created_at?: string;
          id?: string;
          key?: string | null;
          kind?: string;
          name: string;
          owner_id?: string | null;
          position?: number;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          key?: string | null;
          kind?: string;
          name?: string;
          owner_id?: string | null;
          position?: number;
        };
        Relationships: [];
      };
      budget_incomes: {
        Row: {
          amount_cents: number | null;
          created_at: string;
          created_by: string;
          family_id: string | null;
          id: string;
          leftover_cents: number | null;
          user_id: string | null;
        };
        Insert: {
          amount_cents?: number | null;
          created_at?: string;
          created_by?: string;
          family_id?: string | null;
          id?: string;
          leftover_cents?: number | null;
          user_id?: string | null;
        };
        Update: {
          amount_cents?: number | null;
          created_at?: string;
          created_by?: string;
          family_id?: string | null;
          id?: string;
          leftover_cents?: number | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      budgets: {
        Row: {
          amount_cents: number;
          category_id: string | null;
          created_at: string;
          created_by: string;
          family_id: string | null;
          id: string;
          merchant: string | null;
          merchant_name: string | null;
          user_id: string | null;
        };
        Insert: {
          amount_cents: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string;
          family_id?: string | null;
          id?: string;
          merchant?: string | null;
          merchant_name?: string | null;
          user_id?: string | null;
        };
        Update: {
          amount_cents?: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string;
          family_id?: string | null;
          id?: string;
          merchant?: string | null;
          merchant_name?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      calendars: {
        Row: {
          created_at: string;
          family_id: string | null;
          id: string;
          kind: Database["public"]["Enums"]["calendar_kind"];
          name: string;
          owner_id: string | null;
        };
        Insert: {
          created_at?: string;
          family_id?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["calendar_kind"];
          name: string;
          owner_id?: string | null;
        };
        Update: {
          created_at?: string;
          family_id?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["calendar_kind"];
          name?: string;
          owner_id?: string | null;
        };
        Relationships: [];
      };
      category_rules: {
        Row: {
          category_id: string;
          created_at: string;
          id: string;
          merchant: string;
          user_id: string;
        };
        Insert: {
          category_id: string;
          created_at?: string;
          id?: string;
          merchant: string;
          user_id?: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          id?: string;
          merchant?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      exercises: {
        Row: {
          created_at: string;
          equipment: string | null;
          id: string;
          key: string | null;
          kind: Database["public"]["Enums"]["exercise_kind"];
          muscle_group: string;
          name: string;
          notes: string | null;
          owner_id: string | null;
        };
        Insert: {
          created_at?: string;
          equipment?: string | null;
          id?: string;
          key?: string | null;
          kind?: Database["public"]["Enums"]["exercise_kind"];
          muscle_group?: string;
          name: string;
          notes?: string | null;
          owner_id?: string | null;
        };
        Update: {
          created_at?: string;
          equipment?: string | null;
          id?: string;
          key?: string | null;
          kind?: Database["public"]["Enums"]["exercise_kind"];
          muscle_group?: string;
          name?: string;
          notes?: string | null;
          owner_id?: string | null;
        };
        Relationships: [];
      };
      families: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          name: string;
          settings: Json;
        };
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name: string;
          settings?: Json;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name?: string;
          settings?: Json;
        };
        Relationships: [];
      };
      family_invites: {
        Row: {
          code: string;
          created_at: string;
          created_by: string;
          expires_at: string;
          family_id: string;
        };
        Insert: {
          code?: string;
          created_at?: string;
          created_by?: string;
          expires_at?: string;
          family_id: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          created_by?: string;
          expires_at?: string;
          family_id?: string;
        };
        Relationships: [];
      };
      family_members: {
        Row: {
          family_id: string;
          joined_at: string;
          role: Database["public"]["Enums"]["family_role"];
          user_id: string;
        };
        Insert: {
          family_id: string;
          joined_at?: string;
          role?: Database["public"]["Enums"]["family_role"];
          user_id: string;
        };
        Update: {
          family_id?: string;
          joined_at?: string;
          role?: Database["public"]["Enums"]["family_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      item_assignees: {
        Row: {
          item_id: string;
          user_id: string;
        };
        Insert: {
          item_id: string;
          user_id: string;
        };
        Update: {
          item_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      item_calendars: {
        Row: {
          calendar_id: string;
          item_id: string;
        };
        Insert: {
          calendar_id: string;
          item_id: string;
        };
        Update: {
          calendar_id?: string;
          item_id?: string;
        };
        Relationships: [];
      };
      item_occurrences: {
        Row: {
          cancelled: boolean;
          completed_at: string | null;
          end_at: string | null;
          item_id: string;
          notes: string | null;
          original_start: string;
          start_at: string | null;
          title: string | null;
        };
        Insert: {
          cancelled?: boolean;
          completed_at?: string | null;
          end_at?: string | null;
          item_id: string;
          notes?: string | null;
          original_start: string;
          start_at?: string | null;
          title?: string | null;
        };
        Update: {
          cancelled?: boolean;
          completed_at?: string | null;
          end_at?: string | null;
          item_id?: string;
          notes?: string | null;
          original_start?: string;
          start_at?: string | null;
          title?: string | null;
        };
        Relationships: [];
      };
      item_types: {
        Row: {
          created_at: string;
          default_color: string;
          icon: string | null;
          id: string;
          key: string | null;
          name: string;
          owner_id: string | null;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          default_color?: string;
          icon?: string | null;
          id?: string;
          key?: string | null;
          name: string;
          owner_id?: string | null;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          default_color?: string;
          icon?: string | null;
          id?: string;
          key?: string | null;
          name?: string;
          owner_id?: string | null;
          sort_order?: number;
        };
        Relationships: [];
      };
      items: {
        Row: {
          all_day: boolean;
          completed_at: string | null;
          created_at: string;
          created_by: string;
          due_at: string | null;
          end_at: string | null;
          id: string;
          is_task: boolean;
          list_id: string | null;
          notes: string | null;
          parent_id: string | null;
          progress: number;
          rrule: string | null;
          start_at: string | null;
          time_zone: string;
          title: string;
          type_id: string | null;
          updated_at: string;
          urgency: number | null;
        };
        Insert: {
          all_day?: boolean;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string;
          due_at?: string | null;
          end_at?: string | null;
          id?: string;
          is_task?: boolean;
          list_id?: string | null;
          notes?: string | null;
          parent_id?: string | null;
          progress?: number;
          rrule?: string | null;
          start_at?: string | null;
          time_zone?: string;
          title: string;
          type_id?: string | null;
          updated_at?: string;
          urgency?: number | null;
        };
        Update: {
          all_day?: boolean;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string;
          due_at?: string | null;
          end_at?: string | null;
          id?: string;
          is_task?: boolean;
          list_id?: string | null;
          notes?: string | null;
          parent_id?: string | null;
          progress?: number;
          rrule?: string | null;
          start_at?: string | null;
          time_zone?: string;
          title?: string;
          type_id?: string | null;
          updated_at?: string;
          urgency?: number | null;
        };
        Relationships: [];
      };
      meals: {
        Row: {
          created_at: string;
          family_id: string | null;
          favorite: boolean;
          id: string;
          ingredients: string[];
          instructions: string | null;
          last_shopped_at: string | null;
          name: string;
          notes: string | null;
          nutrition: Json;
          servings: number | null;
          source_url: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          family_id?: string | null;
          favorite?: boolean;
          id?: string;
          ingredients?: string[];
          instructions?: string | null;
          last_shopped_at?: string | null;
          name: string;
          notes?: string | null;
          nutrition?: Json;
          servings?: number | null;
          source_url?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          family_id?: string | null;
          favorite?: boolean;
          id?: string;
          ingredients?: string[];
          instructions?: string | null;
          last_shopped_at?: string | null;
          name?: string;
          notes?: string | null;
          nutrition?: Json;
          servings?: number | null;
          source_url?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      period_days: {
        Row: {
          created_at: string;
          day: string;
          flow: string | null;
          id: string;
          mood: string | null;
          notes: string | null;
          symptoms: string[];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          day: string;
          flow?: string | null;
          id?: string;
          mood?: string | null;
          notes?: string | null;
          symptoms?: string[];
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          day?: string;
          flow?: string | null;
          id?: string;
          mood?: string | null;
          notes?: string | null;
          symptoms?: string[];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      plaid_tokens: {
        Row: {
          connection_id: string;
          token_secret_id: string;
          transactions_cursor: string | null;
          updated_at: string;
        };
        Insert: {
          connection_id: string;
          token_secret_id: string;
          transactions_cursor?: string | null;
          updated_at?: string;
        };
        Update: {
          connection_id?: string;
          token_secret_id?: string;
          transactions_cursor?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          archive_after_days: number;
          avatar_color: string;
          created_at: string;
          display_name: string;
          hidden_tabs: string[];
          id: string;
          plaid_enabled: boolean;
          theme: string;
          time_zone: string;
          week_start: number;
          weight_unit: string;
        };
        Insert: {
          archive_after_days?: number;
          avatar_color?: string;
          created_at?: string;
          display_name?: string;
          hidden_tabs?: string[];
          id: string;
          plaid_enabled?: boolean;
          theme?: string;
          time_zone?: string;
          week_start?: number;
          weight_unit?: string;
        };
        Update: {
          archive_after_days?: number;
          avatar_color?: string;
          created_at?: string;
          display_name?: string;
          hidden_tabs?: string[];
          id?: string;
          plaid_enabled?: boolean;
          theme?: string;
          time_zone?: string;
          week_start?: number;
          weight_unit?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          last_used_at: string | null;
          p256dh: string;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          last_used_at?: string | null;
          p256dh: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          last_used_at?: string | null;
          p256dh?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      reminder_deliveries: {
        Row: {
          occurrence_at: string;
          reminder_id: string;
          sent_at: string;
        };
        Insert: {
          occurrence_at: string;
          reminder_id: string;
          sent_at?: string;
        };
        Update: {
          occurrence_at?: string;
          reminder_id?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      reminders: {
        Row: {
          created_at: string;
          id: string;
          item_id: string;
          minutes_before: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          item_id: string;
          minutes_before: number;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          item_id?: string;
          minutes_before?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      savings_goals: {
        Row: {
          account_id: string | null;
          apy: number | null;
          created_at: string;
          created_by: string | null;
          family_id: string | null;
          id: string;
          kind: string;
          monthly_cents: number | null;
          name: string;
          pay_day: number | null;
          saved_cents: number;
          start_cents: number | null;
          target_cents: number | null;
          target_date: string | null;
          user_id: string | null;
        };
        Insert: {
          account_id?: string | null;
          apy?: number | null;
          created_at?: string;
          created_by?: string | null;
          family_id?: string | null;
          id?: string;
          kind: string;
          monthly_cents?: number | null;
          name: string;
          pay_day?: number | null;
          saved_cents?: number;
          start_cents?: number | null;
          target_cents?: number | null;
          target_date?: string | null;
          user_id?: string | null;
        };
        Update: {
          account_id?: string | null;
          apy?: number | null;
          created_at?: string;
          created_by?: string | null;
          family_id?: string | null;
          id?: string;
          kind?: string;
          monthly_cents?: number | null;
          name?: string;
          pay_day?: number | null;
          saved_cents?: number;
          start_cents?: number | null;
          target_cents?: number | null;
          target_date?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      shopping_items: {
        Row: {
          category: string;
          checked: boolean;
          checked_at: string | null;
          checked_by: string | null;
          created_at: string;
          family_id: string | null;
          id: string;
          name: string;
          notes: string | null;
          quantity: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          category?: string;
          checked?: boolean;
          checked_at?: string | null;
          checked_by?: string | null;
          created_at?: string;
          family_id?: string | null;
          id?: string;
          name: string;
          notes?: string | null;
          quantity?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          category?: string;
          checked?: boolean;
          checked_at?: string | null;
          checked_by?: string | null;
          created_at?: string;
          family_id?: string | null;
          id?: string;
          name?: string;
          notes?: string | null;
          quantity?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      todo_lists: {
        Row: {
          created_at: string;
          family_id: string | null;
          icon: string | null;
          id: string;
          name: string;
          owner_id: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          family_id?: string | null;
          icon?: string | null;
          id?: string;
          name: string;
          owner_id?: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          family_id?: string | null;
          icon?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      transactions: {
        Row: {
          account_id: string;
          amount_cents: number;
          authorized_date: string | null;
          category_by_user: boolean;
          category_id: string | null;
          created_at: string;
          currency: string;
          date: string;
          hidden: boolean;
          id: string;
          logo_url: string | null;
          merchant_name: string | null;
          name: string;
          note: string | null;
          pending: boolean;
          pending_transaction_id: string | null;
          pfc_detailed: string | null;
          pfc_primary: string | null;
          plaid_transaction_id: string;
          user_id: string;
        };
        Insert: {
          account_id: string;
          amount_cents: number;
          authorized_date?: string | null;
          category_by_user?: boolean;
          category_id?: string | null;
          created_at?: string;
          currency?: string;
          date: string;
          hidden?: boolean;
          id?: string;
          logo_url?: string | null;
          merchant_name?: string | null;
          name?: string;
          note?: string | null;
          pending?: boolean;
          pending_transaction_id?: string | null;
          pfc_detailed?: string | null;
          pfc_primary?: string | null;
          plaid_transaction_id: string;
          user_id: string;
        };
        Update: {
          account_id?: string;
          amount_cents?: number;
          authorized_date?: string | null;
          category_by_user?: boolean;
          category_id?: string | null;
          created_at?: string;
          currency?: string;
          date?: string;
          hidden?: boolean;
          id?: string;
          logo_url?: string | null;
          merchant_name?: string | null;
          name?: string;
          note?: string | null;
          pending?: boolean;
          pending_transaction_id?: string | null;
          pfc_detailed?: string | null;
          pfc_primary?: string | null;
          plaid_transaction_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      travel_ideas: {
        Row: {
          best_time: string | null;
          checklist: Json;
          cost_high: number | null;
          cost_low: number | null;
          cost_per: string;
          created_at: string;
          destination: string;
          end_date: string | null;
          family_id: string | null;
          favorite: boolean;
          id: string;
          interested: string[];
          item_id: string | null;
          link: string | null;
          nights: number | null;
          notes: string | null;
          start_date: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          best_time?: string | null;
          checklist?: Json;
          cost_high?: number | null;
          cost_low?: number | null;
          cost_per?: string;
          created_at?: string;
          destination: string;
          end_date?: string | null;
          family_id?: string | null;
          favorite?: boolean;
          id?: string;
          interested?: string[];
          item_id?: string | null;
          link?: string | null;
          nights?: number | null;
          notes?: string | null;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          best_time?: string | null;
          checklist?: Json;
          cost_high?: number | null;
          cost_low?: number | null;
          cost_per?: string;
          created_at?: string;
          destination?: string;
          end_date?: string | null;
          family_id?: string | null;
          favorite?: boolean;
          id?: string;
          interested?: string[];
          item_id?: string | null;
          link?: string | null;
          nights?: number | null;
          notes?: string | null;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_type_colors: {
        Row: {
          color: string;
          type_id: string;
          user_id: string;
        };
        Insert: {
          color: string;
          type_id: string;
          user_id?: string;
        };
        Update: {
          color?: string;
          type_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      workout_sets: {
        Row: {
          created_at: string;
          distance_m: number | null;
          done: boolean;
          duration_sec: number | null;
          exercise_id: string;
          id: string;
          is_warmup: boolean;
          position: number;
          reps: number | null;
          rpe: number | null;
          set_number: number;
          user_id: string;
          weight_kg: number | null;
          workout_id: string;
        };
        Insert: {
          created_at?: string;
          distance_m?: number | null;
          done?: boolean;
          duration_sec?: number | null;
          exercise_id: string;
          id?: string;
          is_warmup?: boolean;
          position?: number;
          reps?: number | null;
          rpe?: number | null;
          set_number?: number;
          user_id?: string;
          weight_kg?: number | null;
          workout_id: string;
        };
        Update: {
          created_at?: string;
          distance_m?: number | null;
          done?: boolean;
          duration_sec?: number | null;
          exercise_id?: string;
          id?: string;
          is_warmup?: boolean;
          position?: number;
          reps?: number | null;
          rpe?: number | null;
          set_number?: number;
          user_id?: string;
          weight_kg?: number | null;
          workout_id?: string;
        };
        Relationships: [];
      };
      workouts: {
        Row: {
          created_at: string;
          ended_at: string | null;
          id: string;
          item_id: string | null;
          notes: string | null;
          started_at: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          item_id?: string | null;
          notes?: string | null;
          started_at?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          item_id?: string | null;
          notes?: string | null;
          started_at?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      active_reminders: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Tables"]["reminders"]["Row"][];
      };
      create_family: { Args: { family_name: string }; Returns: string };
      create_family_invite: { Args: { fid: string }; Returns: string };
      join_family: { Args: { invite_code: string }; Returns: string };
      plaid_token: { Args: { conn: string }; Returns: string };
      save_plaid_token: { Args: { conn: string; token: string }; Returns: undefined };
    };
    Enums: {
      calendar_kind: "personal" | "family";
      exercise_kind: "strength" | "bodyweight" | "cardio" | "timed";
      family_role: "owner" | "member";
    };
    CompositeTypes: { [_ in never]: never };
  };
};
