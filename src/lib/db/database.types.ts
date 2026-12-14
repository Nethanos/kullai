
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_model_prices": {
                  Row: {
                    "audio_input_usd": number | null,"cached_input_usd": number,"input_usd": number,"model": string,"output_usd": number,"source": string,"valid_from": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_input_usd"?: number | null,"cached_input_usd": number,"input_usd": number,"model": string,"output_usd": number,"source": string,"valid_from": string
                  }
                  Update: {
                    "audio_input_usd"?: number | null,"cached_input_usd"?: number,"input_usd"?: number,"model"?: string,"output_usd"?: number,"source"?: string,"valid_from"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ai_usage": {
                  Row: {
                    "audio_tokens": number,"cached_tokens": number,"created_at": string,"id": number,"input_by_modality": NonNullable<Json>,"input_tokens": number,"latency_ms": number,"media_type": string | null,"message_id": string | null,"model": string,"ok": boolean,"operation": string,"output_tokens": number,"project_id": string | null,"source": string,"thinking_tokens": number
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_tokens"?: number,"cached_tokens"?: number,"created_at"?: string,"id"?: never,"input_by_modality"?: NonNullable<Json>,"input_tokens": number,"latency_ms": number,"media_type"?: string | null,"message_id"?: string | null,"model": string,"ok": boolean,"operation": string,"output_tokens": number,"project_id"?: string | null,"source": string,"thinking_tokens"?: number
                  }
                  Update: {
                    "audio_tokens"?: number,"cached_tokens"?: number,"created_at"?: string,"id"?: never,"input_by_modality"?: NonNullable<Json>,"input_tokens"?: number,"latency_ms"?: number,"media_type"?: string | null,"message_id"?: string | null,"model"?: string,"ok"?: boolean,"operation"?: string,"output_tokens"?: number,"project_id"?: string | null,"source"?: string,"thinking_tokens"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_accounts": {
                  Row: {
                    "cancel_at": string | null,"current_period_end": string | null,"current_period_start": string | null,"plan": string | null,"stripe_customer_id": string | null,"stripe_subscription_id": string | null,"subscription_status": string | null,"trial_ends_at": string,"trial_started_at": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_at"?: string | null,"current_period_end"?: string | null,"current_period_start"?: string | null,"plan"?: string | null,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"subscription_status"?: string | null,"trial_ends_at"?: string,"trial_started_at"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "cancel_at"?: string | null,"current_period_end"?: string | null,"current_period_start"?: string | null,"plan"?: string | null,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"subscription_status"?: string | null,"trial_ends_at"?: string,"trial_started_at"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_accounts_user_id_fkey"
      columns: ["user_id"]
      isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "created_at": string,"file_name": string | null,"id": string,"media_type": string,"mime_type": string,"project_id": string,"sender": string,"size_bytes": number,"storage_path": string,"whatsapp_message_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"media_type": string,"mime_type": string,"project_id": string,"sender": string,"size_bytes": number,"storage_path": string,"whatsapp_message_id": string
                  }
                  Update: {
                    "created_at"?: string,"file_name"?: string | null,"id"?: string,"media_type"?: string,"mime_type"?: string,"project_id"?: string,"sender"?: string,"size_bytes"?: number,"storage_path"?: string,"whatsapp_message_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_materials": {
                  Row: {
                    "created_at": string,"event_id": string,"material_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"material_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"material_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_materials_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "project_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_materials_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "materials"
      referencedColumns: ["id"]
    }
                  ]
                },"materials": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"match_key": string,"planned_amount": number | null,"project_id": string,"purchased": boolean,"quantity": number | null,"section": string | null,"source_event_id": string | null,"supplier": string | null,"unit": string | null,"unit_price": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description": string,"id"?: string,"match_key": string,"planned_amount"?: number | null,"project_id": string,"purchased"?: boolean,"quantity"?: number | null,"section"?: string | null,"source_event_id"?: string | null,"supplier"?: string | null,"unit"?: string | null,"unit_price"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"match_key"?: string,"planned_amount"?: number | null,"project_id"?: string,"purchased"?: boolean,"quantity"?: number | null,"section"?: string | null,"source_event_id"?: string | null,"supplier"?: string | null,"unit"?: string | null,"unit_price"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "materials_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "materials_source_event_id_fkey"
      columns: ["source_event_id"]
isOneToOne: false
      referencedRelation: "project_events"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id": string,"name"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"name"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"project_events": {
                  Row: {
                    "ai_extracted_data": Json | null,"created_at": string,"done": boolean,"event_type": string,"extracted_data": NonNullable<Json>,"id": string,"media_type": string,"original_text": string,"part": number,"project_id": string,"sender": string,"status": string,"whatsapp_message_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_extracted_data"?: Json | null,"created_at"?: string,"done"?: boolean,"event_type": string,"extracted_data": NonNullable<Json>,"id"?: string,"media_type": string,"original_text": string,"part"?: number,"project_id": string,"sender": string,"status"?: string,"whatsapp_message_id": string
                  }
                  Update: {
                    "ai_extracted_data"?: Json | null,"created_at"?: string,"done"?: boolean,"event_type"?: string,"extracted_data"?: NonNullable<Json>,"id"?: string,"media_type"?: string,"original_text"?: string,"part"?: number,"project_id"?: string,"sender"?: string,"status"?: string,"whatsapp_message_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_events_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string | null,"expires_at": string,"id": string,"project_id": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"project_id": string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"project_id"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_invites_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_invites_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_members": {
                  Row: {
                    "created_at": string,"project_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"project_id": string,"role": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"project_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_members_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "address": string | null,"archived_at": string | null,"auto_approve_types": (string)[],"created_at": string,"created_by": string | null,"expected_end_date": string | null,"id": string,"link_code": string | null,"name": string,"planned_budget": number | null,"start_date": string | null,"status": string,"whatsapp_group_jid": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"archived_at"?: string | null,"auto_approve_types"?: (string)[],"created_at"?: string,"created_by"?: string | null,"expected_end_date"?: string | null,"id"?: string,"link_code"?: string | null,"name": string,"planned_budget"?: number | null,"start_date"?: string | null,"status"?: string,"whatsapp_group_jid"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"archived_at"?: string | null,"auto_approve_types"?: (string)[],"created_at"?: string,"created_by"?: string | null,"expected_end_date"?: string | null,"id"?: string,"link_code"?: string | null,"name"?: string,"planned_budget"?: number | null,"start_date"?: string | null,"status"?: string,"whatsapp_group_jid"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "ai_usage_costs": {
                  Row: {
                    "audio_tokens": number,"cached_tokens": number,"cost_usd": number | null,"created_at": string,"id": number,"input_by_modality": NonNullable<Json>,"input_tokens": number,"latency_ms": number,"media_type": string | null,"message_id": string | null,"model": string,"ok": boolean,"operation": string,"output_tokens": number,"price_valid_from": string | null,"project_id": string | null,"source": string,"thinking_tokens": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_invite":
{ Args: { "p_token": string }; Returns: string
                           },
"apply_materials_list":
{ Args: { "p_changed": Json,"p_event": string,"p_new": Json,"p_remove": (string)[] }; Returns: undefined
                           },
"approve_expense":
{ Args: { "p_data": Json,"p_event": string,"p_material_ids": (string)[] }; Returns: undefined
                           },
"billing_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"expense_event_project":
{ Args: { "p_event": string }; Returns: string
                           },
"expense_material_valid":
{ Args: { "p_event": string,"p_material": string }; Returns: boolean
                           },
"file_project":
{ Args: { "p_name": string }; Returns: string
                           },
"is_project_member":
{ Args: { "p_project": string }; Returns: boolean
                           },
"is_project_owner":
{ Args: { "p_project": string }; Returns: boolean
                           },
"new_link_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"project_access":
{ Args: { "p_project": string }; Returns: Json
                           },
"regenerate_link_code":
{ Args: { "p_project": string }; Returns: string
                           },
"shares_project":
{ Args: { "p_user": string }; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
