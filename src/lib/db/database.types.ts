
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
            "documentos": {
                  Row: {
                    "created_at": string,"id": string,"mime_type": string,"nome_arquivo": string | null,"obra_id": string,"remetente": string,"storage_path": string,"tamanho_bytes": number,"tipo_midia": string,"whatsapp_message_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"mime_type": string,"nome_arquivo"?: string | null,"obra_id": string,"remetente": string,"storage_path": string,"tamanho_bytes": number,"tipo_midia": string,"whatsapp_message_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"mime_type"?: string,"nome_arquivo"?: string | null,"obra_id"?: string,"remetente"?: string,"storage_path"?: string,"tamanho_bytes"?: number,"tipo_midia"?: string,"whatsapp_message_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documentos_obra_id_fkey"
      columns: ["obra_id"]
isOneToOne: false
      referencedRelation: "obras"
      referencedColumns: ["id"]
    }
                  ]
                },"eventos_obra": {
                  Row: {
                    "concluido": boolean,"created_at": string,"dados_extraidos": NonNullable<Json>,"id": string,"obra_id": string,"parte": number,"remetente": string,"status": string,"texto_original_ou_transcricao": string,"tipo_evento": string,"tipo_midia": string,"whatsapp_message_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "concluido"?: boolean,"created_at"?: string,"dados_extraidos": NonNullable<Json>,"id"?: string,"obra_id": string,"parte"?: number,"remetente": string,"status"?: string,"texto_original_ou_transcricao": string,"tipo_evento": string,"tipo_midia": string,"whatsapp_message_id": string
                  }
                  Update: {
                    "concluido"?: boolean,"created_at"?: string,"dados_extraidos"?: NonNullable<Json>,"id"?: string,"obra_id"?: string,"parte"?: number,"remetente"?: string,"status"?: string,"texto_original_ou_transcricao"?: string,"tipo_evento"?: string,"tipo_midia"?: string,"whatsapp_message_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "eventos_obra_obra_id_fkey"
      columns: ["obra_id"]
isOneToOne: false
      referencedRelation: "obras"
      referencedColumns: ["id"]
    }
                  ]
                },"gasto_materiais": {
                  Row: {
                    "created_at": string,"evento_id": string,"material_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"evento_id": string,"material_id": string
                  }
                  Update: {
                    "created_at"?: string,"evento_id"?: string,"material_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gasto_materiais_evento_id_fkey"
      columns: ["evento_id"]
isOneToOne: false
      referencedRelation: "eventos_obra"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gasto_materiais_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "materiais"
      referencedColumns: ["id"]
    }
                  ]
                },"materiais": {
                  Row: {
                    "chave": string,"comprado": boolean,"created_at": string,"descricao": string,"fornecedor": string | null,"grupo": string | null,"id": string,"obra_id": string,"origem_evento_id": string | null,"preco_unitario": number | null,"quantidade": number | null,"unidade": string | null,"updated_at": string,"valor_previsto": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chave": string,"comprado"?: boolean,"created_at"?: string,"descricao": string,"fornecedor"?: string | null,"grupo"?: string | null,"id"?: string,"obra_id": string,"origem_evento_id"?: string | null,"preco_unitario"?: number | null,"quantidade"?: number | null,"unidade"?: string | null,"updated_at"?: string,"valor_previsto"?: number | null
                  }
                  Update: {
                    "chave"?: string,"comprado"?: boolean,"created_at"?: string,"descricao"?: string,"fornecedor"?: string | null,"grupo"?: string | null,"id"?: string,"obra_id"?: string,"origem_evento_id"?: string | null,"preco_unitario"?: number | null,"quantidade"?: number | null,"unidade"?: string | null,"updated_at"?: string,"valor_previsto"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "materiais_obra_id_fkey"
      columns: ["obra_id"]
isOneToOne: false
      referencedRelation: "obras"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "materiais_origem_evento_id_fkey"
      columns: ["origem_evento_id"]
isOneToOne: false
      referencedRelation: "eventos_obra"
      referencedColumns: ["id"]
    }
                  ]
                },"obra_convites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string | null,"expires_at": string,"id": string,"obra_id": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"obra_id": string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"obra_id"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "obra_convites_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "obra_convites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "obra_convites_obra_id_fkey"
      columns: ["obra_id"]
isOneToOne: false
      referencedRelation: "obras"
      referencedColumns: ["id"]
    }
                  ]
                },"obra_membros": {
                  Row: {
                    "created_at": string,"obra_id": string,"papel": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"obra_id": string,"papel": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"obra_id"?: string,"papel"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "obra_membros_obra_id_fkey"
      columns: ["obra_id"]
isOneToOne: false
      referencedRelation: "obras"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "obra_membros_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"obras": {
                  Row: {
                    "aprovacao_automatica": (string)[],"codigo_vinculo": string | null,"created_at": string,"created_by": string | null,"data_entrega_prevista": string | null,"data_inicio": string | null,"endereco": string | null,"id": string,"nome": string,"orcamento_previsto": number | null,"status": string,"whatsapp_group_jid": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aprovacao_automatica"?: (string)[],"codigo_vinculo"?: string | null,"created_at"?: string,"created_by"?: string | null,"data_entrega_prevista"?: string | null,"data_inicio"?: string | null,"endereco"?: string | null,"id"?: string,"nome": string,"orcamento_previsto"?: number | null,"status"?: string,"whatsapp_group_jid"?: string | null
                  }
                  Update: {
                    "aprovacao_automatica"?: (string)[],"codigo_vinculo"?: string | null,"created_at"?: string,"created_by"?: string | null,"data_entrega_prevista"?: string | null,"data_inicio"?: string | null,"endereco"?: string | null,"id"?: string,"nome"?: string,"orcamento_previsto"?: number | null,"status"?: string,"whatsapp_group_jid"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "obras_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"nome": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id": string,"nome"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"nome"?: string | null
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "aceitar_convite":
{ Args: { "p_token": string }; Returns: string
                           },
"aplicar_lista_materiais":
{ Args: { "p_alterados": Json,"p_evento": string,"p_novos": Json,"p_remover": (string)[] }; Returns: undefined
                           },
"aprovar_gasto":
{ Args: { "p_dados": Json,"p_evento": string,"p_itens": (string)[] }; Returns: undefined
                           },
"compartilha_obra":
{ Args: { "p_user": string }; Returns: boolean
                           },
"gasto_materiais_obra":
{ Args: { "p_evento": string }; Returns: string
                           },
"gasto_material_valido":
{ Args: { "p_evento": string,"p_material": string }; Returns: boolean
                           },
"is_obra_member":
{ Args: { "p_obra": string }; Returns: boolean
                           },
"is_obra_owner":
{ Args: { "p_obra": string }; Returns: boolean
                           },
"novo_codigo_vinculo":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"obra_do_arquivo":
{ Args: { "p_nome": string }; Returns: string
                           },
"regenerar_codigo_vinculo":
{ Args: { "p_obra": string }; Returns: string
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
