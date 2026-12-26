// Supabase Database types
// Auto-generated format compatible with @supabase/supabase-js v2.91+

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      posts: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          content: string;
          author: string;
          chapter: string | null;
          mood: string | null;
          music: string | null;
          embedded_links: Json | null;
          has_media: boolean;
          is_private: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          content: string;
          author?: string;
          chapter?: string | null;
          mood?: string | null;
          music?: string | null;
          embedded_links?: Json | null;
          has_media?: boolean;
          is_private?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          content?: string;
          author?: string;
          chapter?: string | null;
          mood?: string | null;
          music?: string | null;
          embedded_links?: Json | null;
          has_media?: boolean;
          is_private?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'posts_user_id_fkey';
            columns: ['user_id'];
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          id: string;
          username: string;
          display_name: string | null;
          bio: string | null;
          avatar_url: string | null;
          birth_year: number | null;
          /**
           * Legacy column, live in production but unused by the app — age
           * verification uses birth_year. Predates the reconstructed migration
           * history; captured 2026-07-29 (see
           * 20260729010000_capture_undocumented_prod_state.sql). Listed here so
           * the types match the real schema.
           */
          birthdate: string | null;
          age_verified: boolean;
          tos_accepted: boolean;
          theme: string | null;
          current_mood: string | null;
          current_music: string | null;
          status_message: string | null;
          is_admin: boolean;
          is_public: boolean;
          private_chapters: string[];
          username_changed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username: string;
          display_name?: string | null;
          bio?: string | null;
          avatar_url?: string | null;
          birth_year?: number | null;
          age_verified?: boolean;
          tos_accepted?: boolean;
          theme?: string | null;
          current_mood?: string | null;
          current_music?: string | null;
          status_message?: string | null;
          is_admin?: boolean;
          is_public?: boolean;
          private_chapters?: string[];
          username_changed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          username?: string;
          display_name?: string | null;
          bio?: string | null;
          avatar_url?: string | null;
          birth_year?: number | null;
          age_verified?: boolean;
          tos_accepted?: boolean;
          theme?: string | null;
          current_mood?: string | null;
          current_music?: string | null;
          status_message?: string | null;
          is_admin?: boolean;
          is_public?: boolean;
          private_chapters?: string[];
          username_changed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_id_fkey';
            columns: ['id'];
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      post_reactions: {
        Row: {
          id: string;
          post_id: string;
          user_id: string;
          reaction_type: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          user_id: string;
          reaction_type: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          post_id?: string;
          user_id?: string;
          reaction_type?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'post_reactions_post_id_fkey';
            columns: ['post_id'];
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'post_reactions_user_id_fkey';
            columns: ['user_id'];
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      // M1: post_likes table retired — likes merged into post_reactions.
      user_blocks: {
        Row: {
          id: string;
          blocker_id: string;
          blocked_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          blocker_id: string;
          blocked_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          blocker_id?: string;
          blocked_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    // No views exist in the schema — reads go through RPC functions.
    Views: Record<string, never>;
    Functions: {
      // SECURITY DEFINER function to set COPPA fields.
      // Bypasses the protect_coppa_fields trigger via session variable.
      set_age_verification: {
        Args: {
          p_birth_year: number;
          p_tos_accepted: boolean;
        };
        Returns: undefined;
      };
      get_posts_with_reactions: {
        Args: {
          p_cursor: string | null;
          p_limit: number;
        };
        Returns: Array<{
          id: string;
          user_id: string;
          title: string;
          content: string;
          author: string;
          chapter: string | null;
          mood: string | null;
          music: string | null;
          embedded_links: Json | null;
          has_media: boolean;
          is_private: boolean;
          created_at: string;
          updated_at: string;
          profile_display_name: string | null;
          profile_avatar_url: string | null;
          content_truncated: boolean;
          reactions: Record<string, number>;
          user_reactions: string[];
        }>;
      };
      // M2: Single-post RPC — returns full content for view/edit modes.
      get_post_by_id: {
        Args: {
          p_post_id: string;
        };
        Returns: Array<{
          id: string;
          user_id: string;
          title: string;
          content: string;
          author: string;
          chapter: string | null;
          mood: string | null;
          music: string | null;
          embedded_links: Json | null;
          has_media: boolean;
          is_private: boolean;
          created_at: string;
          updated_at: string;
          profile_display_name: string | null;
          profile_avatar_url: string | null;
          content_truncated: boolean;
          reactions: Record<string, number>;
          user_reactions: string[];
        }>;
      };
      // Username availability for sign-up and the profile editor. Boolean only.
      is_username_available: {
        Args: { p_username: string };
        Returns: boolean;
      };
      // Chapter listing for autocomplete/browsing
      get_user_chapters: {
        Args: Record<string, never>;
        Returns: Array<{
          chapter: string;
          post_count: number;
          latest_post: string;
        }>;
      };
      // Public profile: returns profile + posts for shareable profiles
      get_public_profile: {
        Args: {
          p_username: string;
        };
        Returns: Json | null;
      };
      // Unblock only, despite the name (20261022010000, findings 115-116): it
      // deletes the caller's block on this id and always returns false. Blocks
      // are made by username (block_user_by_username).
      toggle_user_block: {
        Args: {
          p_target_user_id: string;
        };
        Returns: { is_blocked: boolean };
      };
      // The caller's blocks, newest first. username and display_name are null
      // unless the blocked person's page is public. Safe only because nothing
      // blocks a raw id, neither an RPC (115) nor a direct insert into
      // user_blocks (118, 20261216000000): one read off a reaction would come
      // back named.
      get_blocked_users: {
        Args: Record<string, never>;
        Returns: {
          blocked_id: string;
          created_at: string | null;
          username: string | null;
          display_name: string | null;
        }[];
      };
      // Apple Guideline 1.2: file a report against a public entry. Callable by
      // anon so a signed-out visitor on a shared link can still flag content.
      report_public_post: {
        Args: {
          p_post_id: string;
          p_reason: string;
          p_details: string | null;
        };
        Returns: { reported: boolean };
      };
      // The same for the page itself. Keeps a copy of its words with the report.
      report_public_profile: {
        Args: {
          p_username: string;
          p_reason: string;
          p_details: string | null;
        };
        Returns: { reported: boolean };
      };
      // Admin-only moderation. Both raise 'admin only' unless is_admin() is
      // true for the caller, which is what keeps content_reports invisible to
      // everyone else while still being actionable by the operator.
      admin_list_reports: {
        Args: {
          p_status: string | null;
        };
        Returns: {
          report_id: string;
          reason: string;
          details: string | null;
          status: string;
          created_at: string;
          /** Null: the report is about the author's page, and title and excerpt are its text. */
          post_id: string | null;
          post_title: string | null;
          post_excerpt: string | null;
          post_is_private: boolean | null;
          author_username: string | null;
          reporter_username: string | null;
          report_count: number;
        }[];
      };
      admin_resolve_report: {
        Args: {
          p_report_id: string;
          p_action: 'remove' | 'dismiss' | 'restore';
        };
        Returns: string;
      };
      // Apple Guideline 1.2: block a public page's owner. Resolves the username
      // server-side because get_public_profile does not expose the user id.
      block_user_by_username: {
        Args: {
          p_username: string;
        };
        Returns: { is_blocked: boolean };
      };
      // Apple Guideline 5.1.1: Delete the authenticated user's account and all data.
      delete_user_account: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      // GDPR Article 15: Export all user data as a JSON blob.
      export_user_data: {
        Args: Record<string, never>;
        Returns: {
          profile: Database['public']['Tables']['profiles']['Row'];
          posts: Array<Database['public']['Tables']['posts']['Row']>;
          reactions: Array<Database['public']['Tables']['post_reactions']['Row']>;
          blocks: Array<Database['public']['Tables']['user_blocks']['Row']>;
        };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
