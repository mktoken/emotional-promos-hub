export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      audit_events: {
        Row: {
          action: string
          actor_id: string | null
          actor_type: string
          after_ref: string | null
          before_ref: string | null
          checkpoint: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_type: string
          after_ref?: string | null
          before_ref?: string | null
          checkpoint?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_type?: string
          after_ref?: string | null
          before_ref?: string | null
          checkpoint?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
        }
        Relationships: []
      }
      catalog_approvals: {
        Row: {
          actor_id: string | null
          created_at: string
          decided_at: string
          decision: string
          id: string
          is_current: boolean
          notes: string | null
          scope: string
          source_evidence_id: string | null
          subject_id: string
          subject_type: string
          updated_at: string
          version_ref: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          decided_at?: string
          decision: string
          id?: string
          is_current?: boolean
          notes?: string | null
          scope: string
          source_evidence_id?: string | null
          subject_id: string
          subject_type: string
          updated_at?: string
          version_ref?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          decided_at?: string
          decision?: string
          id?: string
          is_current?: boolean
          notes?: string | null
          scope?: string
          source_evidence_id?: string | null
          subject_id?: string
          subject_type?: string
          updated_at?: string
          version_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catalog_approvals_source_evidence_id_fkey"
            columns: ["source_evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_asset_registry: {
        Row: {
          approval_status: string
          created_at: string
          file_size_bytes: number | null
          height: number | null
          id: string
          identity_status: string
          metadata: NonNullable<Json>
          mime_type: string | null
          original_filename: string | null
          proveedor_id: string | null
          public_url: string | null
          rights_status: string
          sha256: string
          source_document_id: string | null
          source_uri: string | null
          technical_status: string
          updated_at: string
          version: number
          visual_status: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          created_at?: string
          file_size_bytes?: number | null
          height?: number | null
          id?: string
          identity_status?: string
          metadata?: NonNullable<Json>
          mime_type?: string | null
          original_filename?: string | null
          proveedor_id?: string | null
          public_url?: string | null
          rights_status?: string
          sha256: string
          source_document_id?: string | null
          source_uri?: string | null
          technical_status?: string
          updated_at?: string
          version?: number
          visual_status?: string
          width?: number | null
        }
        Update: {
          approval_status?: string
          created_at?: string
          file_size_bytes?: number | null
          height?: number | null
          id?: string
          identity_status?: string
          metadata?: NonNullable<Json>
          mime_type?: string | null
          original_filename?: string | null
          proveedor_id?: string | null
          public_url?: string | null
          rights_status?: string
          sha256?: string
          source_document_id?: string | null
          source_uri?: string | null
          technical_status?: string
          updated_at?: string
          version?: number
          visual_status?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "catalog_asset_registry_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_asset_registry_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_attribute_definitions: {
        Row: {
          active: boolean
          created_at: string
          data_type: string
          family_scope: string | null
          id: string
          is_required: boolean
          key: string
          label: string
          unit_type: string
          updated_at: string
          validation_metadata: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          data_type: string
          family_scope?: string | null
          id?: string
          is_required?: boolean
          key: string
          label: string
          unit_type?: string
          updated_at?: string
          validation_metadata?: NonNullable<Json>
          version?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          data_type?: string
          family_scope?: string | null
          id?: string
          is_required?: boolean
          key?: string
          label?: string
          unit_type?: string
          updated_at?: string
          validation_metadata?: NonNullable<Json>
          version?: number
        }
        Relationships: []
      }
      catalog_attribute_values: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          confidence: number | null
          created_at: string
          definition_id: string
          id: string
          is_current: boolean
          normalization_status: string
          normalized_value: Json | null
          raw_value: string | null
          source_evidence_id: string | null
          subject_id: string
          subject_type: string
          unit: string | null
          updated_at: string
          value_version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          confidence?: number | null
          created_at?: string
          definition_id: string
          id?: string
          is_current?: boolean
          normalization_status?: string
          normalized_value?: Json | null
          raw_value?: string | null
          source_evidence_id?: string | null
          subject_id: string
          subject_type: string
          unit?: string | null
          updated_at?: string
          value_version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          confidence?: number | null
          created_at?: string
          definition_id?: string
          id?: string
          is_current?: boolean
          normalization_status?: string
          normalized_value?: Json | null
          raw_value?: string | null
          source_evidence_id?: string | null
          subject_id?: string
          subject_type?: string
          unit?: string | null
          updated_at?: string
          value_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "catalog_attribute_values_definition_id_fkey"
            columns: ["definition_id"]
            isOneToOne: false
            referencedRelation: "catalog_attribute_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_attribute_values_source_evidence_id_fkey"
            columns: ["source_evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_governance_state: {
        Row: {
          content_status: string
          created_at: string
          data_status: string
          id: string
          identity_status: string
          image_status: string
          last_reviewed_at: string | null
          last_reviewed_by: string | null
          producto_b2b_id: string
          review_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_status?: string
          created_at?: string
          data_status?: string
          id?: string
          identity_status?: string
          image_status?: string
          last_reviewed_at?: string | null
          last_reviewed_by?: string | null
          producto_b2b_id: string
          review_status?: string
          updated_at?: string
        }
        Update: {
          content_status?: string
          created_at?: string
          data_status?: string
          id?: string
          identity_status?: string
          image_status?: string
          last_reviewed_at?: string | null
          last_reviewed_by?: string | null
          producto_b2b_id?: string
          review_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_governance_state_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: true
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_governance_state_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: true
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_price_cache: {
        Row: {
          calculated_at: string | null
          created_at: string
          currency: string
          id: string
          id_interno: string | null
          min_price_before_tax_mxn: number | null
          price_status: string
          pricing_rule_set_id: string | null
          pricing_warning: string | null
          producto_b2b_id: string | null
          provider_code: string | null
          source_oferta_id: string | null
          tax_included: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calculated_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          id_interno?: string | null
          min_price_before_tax_mxn?: number | null
          price_status?: string
          pricing_rule_set_id?: string | null
          pricing_warning?: string | null
          producto_b2b_id?: string | null
          provider_code?: string | null
          source_oferta_id?: string | null
          tax_included?: boolean
          updated_at?: string
        }
        Update: {
          calculated_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          id_interno?: string | null
          min_price_before_tax_mxn?: number | null
          price_status?: string
          pricing_rule_set_id?: string | null
          pricing_warning?: string | null
          producto_b2b_id?: string | null
          provider_code?: string | null
          source_oferta_id?: string | null
          tax_included?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_price_cache_pricing_rule_set_id_fkey"
            columns: ["pricing_rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_source_oferta_id_fkey"
            columns: ["source_oferta_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_price_cache_v2_generations: {
        Row: {
          candidate_count: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          error_count: number
          id: string
          idempotency_key: string
          mode: string
          priced_count: number
          processed_count: number
          request_id: string | null
          request_quote_count: number
          rule_set_id: string
          started_at: string
          status: string
          unavailable_count: number
          unresolved_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          candidate_count?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error_count?: number
          id?: string
          idempotency_key: string
          mode: string
          priced_count?: number
          processed_count?: number
          request_id?: string | null
          request_quote_count?: number
          rule_set_id: string
          started_at?: string
          status: string
          unavailable_count?: number
          unresolved_count?: number
          updated_at?: string
        }
        Update: {
          candidate_count?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          error_count?: number
          id?: string
          idempotency_key?: string
          mode?: string
          priced_count?: number
          processed_count?: number
          request_id?: string | null
          request_quote_count?: number
          rule_set_id?: string
          started_at?: string
          status?: string
          unavailable_count?: number
          unresolved_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_price_cache_v2_generations_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_price_cache_v2_shadow: {
        Row: {
          calculation_version: string
          computed_at: string
          created_at: string
          currency: string
          generation_id: string
          id: string
          minimum_quantity: number | null
          price_before_tax_mxn: number | null
          product_id: string
          public_price_status: string
          rule_set_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calculation_version: string
          computed_at?: string
          created_at?: string
          currency?: string
          generation_id: string
          id?: string
          minimum_quantity?: number | null
          price_before_tax_mxn?: number | null
          product_id: string
          public_price_status: string
          rule_set_id: string
          updated_at?: string
        }
        Update: {
          calculation_version?: string
          computed_at?: string
          created_at?: string
          currency?: string
          generation_id?: string
          id?: string
          minimum_quantity?: number | null
          price_before_tax_mxn?: number | null
          product_id?: string
          public_price_status?: string
          rule_set_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_generation_fk"
            columns: ["generation_id"]
            isOneToOne: false
            referencedRelation: "catalog_price_cache_v2_generations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_product_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_product_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_rule_set_fk"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_price_v2_releases: {
        Row: {
          created_at: string
          generation_id: string
          id: string
          is_current: boolean
          published_at: string | null
          published_by: string | null
          superseded_at: string | null
          superseded_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          generation_id: string
          id?: string
          is_current?: boolean
          published_at?: string | null
          published_by?: string | null
          superseded_at?: string | null
          superseded_by?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          generation_id?: string
          id?: string
          is_current?: boolean
          published_at?: string | null
          published_by?: string | null
          superseded_at?: string | null
          superseded_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_price_v2_releases_generation_id_fkey"
            columns: ["generation_id"]
            isOneToOne: true
            referencedRelation: "catalog_price_cache_v2_generations"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_product_asset_links: {
        Row: {
          asset_id: string
          created_at: string
          display_order: number
          evidence_id: string | null
          id: string
          link_status: string
          model_id: string | null
          oferta_id: string | null
          producto_b2b_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          role: string
          target_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          display_order?: number
          evidence_id?: string | null
          id?: string
          link_status?: string
          model_id?: string | null
          oferta_id?: string | null
          producto_b2b_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role: string
          target_type: string
          updated_at?: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          display_order?: number
          evidence_id?: string | null
          id?: string
          link_status?: string
          model_id?: string | null
          oferta_id?: string | null
          producto_b2b_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role?: string
          target_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_product_asset_links_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "catalog_asset_registry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_asset_links_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_asset_links_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "catalog_product_models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_asset_links_oferta_id_fkey"
            columns: ["oferta_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_asset_links_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_asset_links_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_product_content: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          available_colors: NonNullable<Json>
          canonical_name: string | null
          created_at: string
          id: string
          is_current: boolean
          model_id: string | null
          producto_b2b_id: string | null
          short_description: string | null
          status: string
          structured_features: NonNullable<Json>
          technical_specifications: NonNullable<Json>
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          available_colors?: NonNullable<Json>
          canonical_name?: string | null
          created_at?: string
          id?: string
          is_current?: boolean
          model_id?: string | null
          producto_b2b_id?: string | null
          short_description?: string | null
          status?: string
          structured_features?: NonNullable<Json>
          technical_specifications?: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          available_colors?: NonNullable<Json>
          canonical_name?: string | null
          created_at?: string
          id?: string
          is_current?: boolean
          model_id?: string | null
          producto_b2b_id?: string | null
          short_description?: string | null
          status?: string
          structured_features?: NonNullable<Json>
          technical_specifications?: NonNullable<Json>
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "catalog_product_content_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "catalog_product_models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_content_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_content_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_product_model_members: {
        Row: {
          created_at: string
          evidence_id: string | null
          id: string
          is_public_default: boolean
          membership_status: string
          model_id: string
          oferta_id: string | null
          producto_b2b_id: string
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
          variant_label: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence_id?: string | null
          id?: string
          is_public_default?: boolean
          membership_status?: string
          model_id: string
          oferta_id?: string | null
          producto_b2b_id: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          variant_label?: string | null
        }
        Update: {
          created_at?: string
          evidence_id?: string | null
          id?: string
          is_public_default?: boolean
          membership_status?: string
          model_id?: string
          oferta_id?: string | null
          producto_b2b_id?: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          variant_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catalog_product_model_members_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_model_members_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "catalog_product_models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_model_members_oferta_id_fkey"
            columns: ["oferta_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_model_members_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_product_model_members_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_product_models: {
        Row: {
          created_at: string
          created_by: string | null
          family_key: string | null
          id: string
          label: string
          model_key: string
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          family_key?: string | null
          id?: string
          label: string
          model_key: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          family_key?: string | null
          id?: string
          label?: string
          model_key?: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      catalog_quality_issues: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          id: string
          issue_code: string
          opened_at: string
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          source_evidence_id: string | null
          status: string
          subject_id: string
          subject_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          issue_code: string
          opened_at?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity: string
          source_evidence_id?: string | null
          status?: string
          subject_id: string
          subject_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          issue_code?: string
          opened_at?: string
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          source_evidence_id?: string | null
          status?: string
          subject_id?: string
          subject_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_quality_issues_source_evidence_id_fkey"
            columns: ["source_evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_source_documents: {
        Row: {
          created_at: string
          file_size_bytes: number | null
          id: string
          ingested_at: string
          metadata: NonNullable<Json>
          mime_type: string | null
          observed_at: string | null
          original_filename: string | null
          proveedor_id: string | null
          rights_status: string
          sha256: string | null
          source_type: string
          source_uri: string | null
          source_version: string | null
          supersedes_document_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_size_bytes?: number | null
          id?: string
          ingested_at?: string
          metadata?: NonNullable<Json>
          mime_type?: string | null
          observed_at?: string | null
          original_filename?: string | null
          proveedor_id?: string | null
          rights_status?: string
          sha256?: string | null
          source_type: string
          source_uri?: string | null
          source_version?: string | null
          supersedes_document_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          file_size_bytes?: number | null
          id?: string
          ingested_at?: string
          metadata?: NonNullable<Json>
          mime_type?: string | null
          observed_at?: string | null
          original_filename?: string | null
          proveedor_id?: string | null
          rights_status?: string
          sha256?: string | null
          source_type?: string
          source_uri?: string | null
          source_version?: string | null
          supersedes_document_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_source_documents_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_source_documents_supersedes_document_id_fkey"
            columns: ["supersedes_document_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_source_evidence: {
        Row: {
          confidence: number | null
          created_at: string
          evidence_excerpt: string | null
          field_path: string | null
          id: string
          locator: string | null
          observed_at: string | null
          page_number: number | null
          raw_value: string | null
          reference_uri: string | null
          source_document_id: string
          status: string
          subject_id: string
          subject_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          evidence_excerpt?: string | null
          field_path?: string | null
          id?: string
          locator?: string | null
          observed_at?: string | null
          page_number?: number | null
          raw_value?: string | null
          reference_uri?: string | null
          source_document_id: string
          status?: string
          subject_id: string
          subject_type: string
          updated_at?: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          evidence_excerpt?: string | null
          field_path?: string | null
          id?: string
          locator?: string | null
          observed_at?: string | null
          page_number?: number | null
          raw_value?: string | null
          reference_uri?: string | null
          source_document_id?: string
          status?: string
          subject_id?: string
          subject_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_source_evidence_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      company_bank_accounts: {
        Row: {
          account_holder: string
          account_number: string | null
          bank_name: string
          branch: string | null
          clabe: string | null
          created_at: string
          currency: string
          id: string
          is_active: boolean
          is_default: boolean
          reference_instructions: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_holder: string
          account_number?: string | null
          bank_name: string
          branch?: string | null
          clabe?: string | null
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          reference_instructions?: string | null
          updated_at?: string
        }
        Update: {
          account_holder?: string
          account_number?: string | null
          bank_name?: string
          branch?: string | null
          clabe?: string | null
          created_at?: string
          currency?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          reference_instructions?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          created_at: string
          direccion: string | null
          email_general: string | null
          firma_default: string | null
          id: string
          is_default: boolean
          logo_url: string | null
          nombre_empresa: string | null
          telefono: string | null
          updated_at: string
          whatsapp_general: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direccion?: string | null
          email_general?: string | null
          firma_default?: string | null
          id?: string
          is_default?: boolean
          logo_url?: string | null
          nombre_empresa?: string | null
          telefono?: string | null
          updated_at?: string
          whatsapp_general?: string | null
        }
        Update: {
          created_at?: string
          direccion?: string | null
          email_general?: string | null
          firma_default?: string | null
          id?: string
          is_default?: boolean
          logo_url?: string | null
          nombre_empresa?: string | null
          telefono?: string | null
          updated_at?: string
          whatsapp_general?: string | null
        }
        Relationships: []
      }
      cotizacion_lead_notes: {
        Row: {
          cotizacion_lead_id: string
          created_at: string
          id: string
          note: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cotizacion_lead_id: string
          created_at?: string
          id?: string
          note: string
          user_id?: string | null
        }
        Update: {
          cotizacion_lead_id?: string
          created_at?: string
          id?: string
          note?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotizacion_lead_notes_cotizacion_lead_id_fkey"
            columns: ["cotizacion_lead_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      cotizacion_status_history: {
        Row: {
          changed_by: string | null
          cotizacion_lead_id: string
          created_at: string
          id: string
          new_status: string
          old_status: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          cotizacion_lead_id: string
          created_at?: string
          id?: string
          new_status: string
          old_status?: string | null
        }
        Update: {
          changed_by?: string | null
          cotizacion_lead_id?: string
          created_at?: string
          id?: string
          new_status?: string
          old_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotizacion_status_history_cotizacion_lead_id_fkey"
            columns: ["cotizacion_lead_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      cotizaciones_leads: {
        Row: {
          articulos_cotizados: NonNullable<Json>
          assigned_to: string | null
          consent_at: string | null
          created_at: string | null
          datos_cliente: NonNullable<Json>
          estado_cotizacion: string | null
          id: string
          last_contacted_at: string | null
          lost_reason: string | null
          marketing_consent: boolean
          next_follow_up_at: string | null
          privacy_url: string | null
          privacy_version: string | null
          public_email_hash: string | null
          public_phone_hash: string | null
          public_request_fingerprint: string | null
          public_request_id: string | null
          public_request_type: string
          public_submission: boolean
          total_estimado: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          articulos_cotizados?: NonNullable<Json>
          assigned_to?: string | null
          consent_at?: string | null
          created_at?: string | null
          datos_cliente?: NonNullable<Json>
          estado_cotizacion?: string | null
          id?: string
          last_contacted_at?: string | null
          lost_reason?: string | null
          marketing_consent?: boolean
          next_follow_up_at?: string | null
          privacy_url?: string | null
          privacy_version?: string | null
          public_email_hash?: string | null
          public_phone_hash?: string | null
          public_request_fingerprint?: string | null
          public_request_id?: string | null
          public_request_type?: string
          public_submission?: boolean
          total_estimado?: number | null
          updated_at?: string | null
        }
        Update: {
          articulos_cotizados?: NonNullable<Json>
          assigned_to?: string | null
          consent_at?: string | null
          created_at?: string | null
          datos_cliente?: NonNullable<Json>
          estado_cotizacion?: string | null
          id?: string
          last_contacted_at?: string | null
          lost_reason?: string | null
          marketing_consent?: boolean
          next_follow_up_at?: string | null
          privacy_url?: string | null
          privacy_version?: string | null
          public_email_hash?: string | null
          public_phone_hash?: string | null
          public_request_fingerprint?: string | null
          public_request_id?: string | null
          public_request_type?: string
          public_submission?: boolean
          total_estimado?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      crm_activities: {
        Row: {
          assigned_to: string | null
          client_id: string | null
          completed_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          deleted_at: string | null
          description: string | null
          due_date: string | null
          id: string
          lead_id: string | null
          outcome: Database["public"]["Enums"]["activity_outcome"] | null
          priority: Database["public"]["Enums"]["activity_priority"]
          title: string
          type: Database["public"]["Enums"]["activity_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          client_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          outcome?: Database["public"]["Enums"]["activity_outcome"] | null
          priority?: Database["public"]["Enums"]["activity_priority"]
          title: string
          type: Database["public"]["Enums"]["activity_type"]
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          client_id?: string | null
          completed_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          deleted_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          outcome?: Database["public"]["Enums"]["activity_outcome"] | null
          priority?: Database["public"]["Enums"]["activity_priority"]
          title?: string
          type?: Database["public"]["Enums"]["activity_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          diff: NonNullable<Json>
          entity_id: string | null
          entity_type: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          diff?: NonNullable<Json>
          entity_id?: string | null
          entity_type: string
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          diff?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string
          id?: string
        }
        Relationships: []
      }
      crm_campaigns: {
        Row: {
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string
          is_active: boolean
          name: string
          objective: string | null
          owner_id: string | null
          start_date: string | null
          target_segment: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          is_active?: boolean
          name: string
          objective?: string | null
          owner_id?: string | null
          start_date?: string | null
          target_segment?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          is_active?: boolean
          name?: string
          objective?: string | null
          owner_id?: string | null
          start_date?: string | null
          target_segment?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      crm_chat_messages: {
        Row: {
          created_at: string
          id: string
          message: string
          metadata: NonNullable<Json>
          role: Database["public"]["Enums"]["chat_message_role"]
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          metadata?: NonNullable<Json>
          role: Database["public"]["Enums"]["chat_message_role"]
          session_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          metadata?: NonNullable<Json>
          role?: Database["public"]["Enums"]["chat_message_role"]
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_chat_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "crm_chat_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_chat_sessions: {
        Row: {
          assigned_to: string | null
          captured_data: NonNullable<Json>
          completed_at: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          intent: string | null
          lead_id: string | null
          source: Database["public"]["Enums"]["lead_source"]
          status: string
          summary: string | null
          updated_at: string
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          captured_data?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          intent?: string | null
          lead_id?: string | null
          source?: Database["public"]["Enums"]["lead_source"]
          status?: string
          summary?: string | null
          updated_at?: string
          visitor_id?: string | null
        }
        Update: {
          assigned_to?: string | null
          captured_data?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          intent?: string | null
          lead_id?: string | null
          source?: Database["public"]["Enums"]["lead_source"]
          status?: string
          summary?: string | null
          updated_at?: string
          visitor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_chat_sessions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_clients: {
        Row: {
          address: string | null
          assigned_to: string | null
          billing_email: string | null
          client_type: Database["public"]["Enums"]["client_type"] | null
          company_name: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          delivery_city: string | null
          delivery_state: string | null
          email: string | null
          id: string
          industry: string | null
          lead_source: Database["public"]["Enums"]["lead_source"] | null
          notes: string | null
          origin_lead_id: string | null
          phone: string | null
          rfc: string | null
          status: Database["public"]["Enums"]["client_status"]
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          assigned_to?: string | null
          billing_email?: string | null
          client_type?: Database["public"]["Enums"]["client_type"] | null
          company_name: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          delivery_city?: string | null
          delivery_state?: string | null
          email?: string | null
          id?: string
          industry?: string | null
          lead_source?: Database["public"]["Enums"]["lead_source"] | null
          notes?: string | null
          origin_lead_id?: string | null
          phone?: string | null
          rfc?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string | null
          assigned_to?: string | null
          billing_email?: string | null
          client_type?: Database["public"]["Enums"]["client_type"] | null
          company_name?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          delivery_city?: string | null
          delivery_state?: string | null
          email?: string | null
          id?: string
          industry?: string | null
          lead_source?: Database["public"]["Enums"]["lead_source"] | null
          notes?: string | null
          origin_lead_id?: string | null
          phone?: string | null
          rfc?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_clients_origin_lead_id_fkey"
            columns: ["origin_lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          department: string | null
          email: string | null
          full_name: string
          id: string
          is_primary: boolean
          notes: string | null
          phone: string | null
          position: string | null
          preferred_channel:
            | Database["public"]["Enums"]["contact_channel"]
            | null
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          department?: string | null
          email?: string | null
          full_name: string
          id?: string
          is_primary?: boolean
          notes?: string | null
          phone?: string | null
          position?: string | null
          preferred_channel?:
            | Database["public"]["Enums"]["contact_channel"]
            | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          department?: string | null
          email?: string | null
          full_name?: string
          id?: string
          is_primary?: boolean
          notes?: string | null
          phone?: string | null
          position?: string | null
          preferred_channel?:
            | Database["public"]["Enums"]["contact_channel"]
            | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_contacts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_deal_products: {
        Row: {
          created_at: string
          created_by: string | null
          customization_method: Database["public"]["Enums"]["customization_method"]
          deal_id: string
          deleted_at: string | null
          id: string
          notes: string | null
          product_id: string | null
          quantity: number
          target_price: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customization_method?: Database["public"]["Enums"]["customization_method"]
          deal_id: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          product_id?: string | null
          quantity?: number
          target_price?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customization_method?: Database["public"]["Enums"]["customization_method"]
          deal_id?: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          product_id?: string | null
          quantity?: number
          target_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_deal_products_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deal_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deal_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_deals: {
        Row: {
          assigned_to: string | null
          branding_goal: Database["public"]["Enums"]["branding_goal"] | null
          budget_range: Database["public"]["Enums"]["budget_range"] | null
          client_id: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          delivery_city: string | null
          delivery_deadline: string | null
          estimated_value: number | null
          event_date: string | null
          expected_close_date: string | null
          id: string
          lead_id: string | null
          lost_at: string | null
          lost_reason: string | null
          probability: number
          stage: Database["public"]["Enums"]["deal_stage"]
          title: string
          updated_at: string
          urgency_level: Database["public"]["Enums"]["urgency_level"]
          won_at: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          branding_goal?: Database["public"]["Enums"]["branding_goal"] | null
          budget_range?: Database["public"]["Enums"]["budget_range"] | null
          client_id: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          delivery_city?: string | null
          delivery_deadline?: string | null
          estimated_value?: number | null
          event_date?: string | null
          expected_close_date?: string | null
          id?: string
          lead_id?: string | null
          lost_at?: string | null
          lost_reason?: string | null
          probability?: number
          stage?: Database["public"]["Enums"]["deal_stage"]
          title: string
          updated_at?: string
          urgency_level?: Database["public"]["Enums"]["urgency_level"]
          won_at?: string | null
        }
        Update: {
          assigned_to?: string | null
          branding_goal?: Database["public"]["Enums"]["branding_goal"] | null
          budget_range?: Database["public"]["Enums"]["budget_range"] | null
          client_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          delivery_city?: string | null
          delivery_deadline?: string | null
          estimated_value?: number | null
          event_date?: string | null
          expected_close_date?: string | null
          id?: string
          lead_id?: string | null
          lost_at?: string | null
          lost_reason?: string | null
          probability?: number
          stage?: Database["public"]["Enums"]["deal_stage"]
          title?: string
          updated_at?: string
          urgency_level?: Database["public"]["Enums"]["urgency_level"]
          won_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_deals_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_lead_import_batches: {
        Row: {
          assigned_to_default: string | null
          campaign_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          duplicate_rows: number
          errors: NonNullable<Json>
          filename: string
          id: string
          inserted_rows: number
          invalid_rows: number
          mapping: NonNullable<Json>
          source: Database["public"]["Enums"]["lead_source"]
          status: Database["public"]["Enums"]["import_batch_status"]
          total_rows: number
        }
        ComputedFields: never
        Insert: {
          assigned_to_default?: string | null
          campaign_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          errors?: NonNullable<Json>
          filename: string
          id?: string
          inserted_rows?: number
          invalid_rows?: number
          mapping?: NonNullable<Json>
          source?: Database["public"]["Enums"]["lead_source"]
          status?: Database["public"]["Enums"]["import_batch_status"]
          total_rows?: number
        }
        Update: {
          assigned_to_default?: string | null
          campaign_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          errors?: NonNullable<Json>
          filename?: string
          id?: string
          inserted_rows?: number
          invalid_rows?: number
          mapping?: NonNullable<Json>
          source?: Database["public"]["Enums"]["lead_source"]
          status?: Database["public"]["Enums"]["import_batch_status"]
          total_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_lead_import_batches_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_leads: {
        Row: {
          assigned_to: string | null
          budget_range: Database["public"]["Enums"]["budget_range"] | null
          campaign_id: string | null
          city: string | null
          client_type: Database["public"]["Enums"]["client_type"] | null
          company_name: string
          contact_name: string | null
          converted_at: string | null
          converted_client_id: string | null
          converted_deal_id: string | null
          created_at: string
          created_by: string | null
          dedupe_hash: string | null
          deleted_at: string | null
          email: string | null
          event_date: string | null
          id: string
          import_batch_id: string | null
          industry: string | null
          last_contacted_at: string | null
          next_follow_up_at: string | null
          notes: string | null
          phone: string | null
          product_interest: string | null
          source: Database["public"]["Enums"]["lead_source"]
          state: string | null
          status: Database["public"]["Enums"]["lead_status"]
          updated_at: string
          web_lead_id: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          budget_range?: Database["public"]["Enums"]["budget_range"] | null
          campaign_id?: string | null
          city?: string | null
          client_type?: Database["public"]["Enums"]["client_type"] | null
          company_name: string
          contact_name?: string | null
          converted_at?: string | null
          converted_client_id?: string | null
          converted_deal_id?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_hash?: string | null
          deleted_at?: string | null
          email?: string | null
          event_date?: string | null
          id?: string
          import_batch_id?: string | null
          industry?: string | null
          last_contacted_at?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          phone?: string | null
          product_interest?: string | null
          source: Database["public"]["Enums"]["lead_source"]
          state?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          updated_at?: string
          web_lead_id?: string | null
          whatsapp?: string | null
        }
        Update: {
          assigned_to?: string | null
          budget_range?: Database["public"]["Enums"]["budget_range"] | null
          campaign_id?: string | null
          city?: string | null
          client_type?: Database["public"]["Enums"]["client_type"] | null
          company_name?: string
          contact_name?: string | null
          converted_at?: string | null
          converted_client_id?: string | null
          converted_deal_id?: string | null
          created_at?: string
          created_by?: string | null
          dedupe_hash?: string | null
          deleted_at?: string | null
          email?: string | null
          event_date?: string | null
          id?: string
          import_batch_id?: string | null
          industry?: string | null
          last_contacted_at?: string | null
          next_follow_up_at?: string | null
          notes?: string | null
          phone?: string | null
          product_interest?: string | null
          source?: Database["public"]["Enums"]["lead_source"]
          state?: string | null
          status?: Database["public"]["Enums"]["lead_status"]
          updated_at?: string
          web_lead_id?: string | null
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_leads_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "crm_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_converted_client_id_fkey"
            columns: ["converted_client_id"]
            isOneToOne: false
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_converted_deal_id_fkey"
            columns: ["converted_deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "crm_lead_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_leads_web_lead_id_fkey"
            columns: ["web_lead_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_notes: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          deleted_at: string | null
          id: string
          lead_id: string | null
          note: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          deleted_at?: string | null
          id?: string
          lead_id?: string | null
          note: string
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          deleted_at?: string | null
          id?: string
          lead_id?: string | null
          note?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "crm_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_notes_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_notes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "crm_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_rules: {
        Row: {
          active_from: string | null
          active_until: string | null
          applies_to: string
          created_at: string
          id: string
          is_active: boolean
          max_discount_percent: number | null
          min_margin_percent: number | null
          name: string
          notes: string | null
          requires_approval: boolean
          role_required: string | null
          rule_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_from?: string | null
          active_until?: string | null
          applies_to: string
          created_at?: string
          id?: string
          is_active?: boolean
          max_discount_percent?: number | null
          min_margin_percent?: number | null
          name: string
          notes?: string | null
          requires_approval?: boolean
          role_required?: string | null
          rule_type: string
          updated_at?: string
        }
        Update: {
          active_from?: string | null
          active_until?: string | null
          applies_to?: string
          created_at?: string
          id?: string
          is_active?: boolean
          max_discount_percent?: number | null
          min_margin_percent?: number | null
          name?: string
          notes?: string | null
          requires_approval?: boolean
          role_required?: string | null
          rule_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      formal_quote_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          formal_quote_id: string
          id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          formal_quote_id: string
          id?: string
          payload?: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          formal_quote_id?: string
          id?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "formal_quote_events_formal_quote_id_fkey"
            columns: ["formal_quote_id"]
            isOneToOne: false
            referencedRelation: "formal_quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      formal_quote_files: {
        Row: {
          created_at: string
          created_by: string | null
          file_name: string
          formal_quote_id: string
          id: string
          kind: string
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          file_name: string
          formal_quote_id: string
          id?: string
          kind: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          file_name?: string
          formal_quote_id?: string
          id?: string
          kind?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "formal_quote_files_formal_quote_id_fkey"
            columns: ["formal_quote_id"]
            isOneToOne: false
            referencedRelation: "formal_quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      formal_quote_items: {
        Row: {
          cantidad: number
          clave_producto: string | null
          color: string | null
          created_at: string
          descripcion: string | null
          descuento_pct: number
          formal_quote_id: string
          id: string
          imagen_url: string | null
          is_kit_parent: boolean
          modelo_comercial: string
          notes: string | null
          notes_customer: string | null
          notes_internal: string | null
          parent_item_id: string | null
          personalizacion: NonNullable<Json>
          position: number
          precio_unitario: number
          print_colors: number | null
          print_method: string | null
          print_status: string
          print_unit_price: number
          product_ref_id: string | null
          setup_fee: number
          source: string
          subtotal: number
          unidad: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantidad: number
          clave_producto?: string | null
          color?: string | null
          created_at?: string
          descripcion?: string | null
          descuento_pct?: number
          formal_quote_id: string
          id?: string
          imagen_url?: string | null
          is_kit_parent?: boolean
          modelo_comercial: string
          notes?: string | null
          notes_customer?: string | null
          notes_internal?: string | null
          parent_item_id?: string | null
          personalizacion?: NonNullable<Json>
          position?: number
          precio_unitario?: number
          print_colors?: number | null
          print_method?: string | null
          print_status?: string
          print_unit_price?: number
          product_ref_id?: string | null
          setup_fee?: number
          source?: string
          subtotal?: number
          unidad?: string
          updated_at?: string
        }
        Update: {
          cantidad?: number
          clave_producto?: string | null
          color?: string | null
          created_at?: string
          descripcion?: string | null
          descuento_pct?: number
          formal_quote_id?: string
          id?: string
          imagen_url?: string | null
          is_kit_parent?: boolean
          modelo_comercial?: string
          notes?: string | null
          notes_customer?: string | null
          notes_internal?: string | null
          parent_item_id?: string | null
          personalizacion?: NonNullable<Json>
          position?: number
          precio_unitario?: number
          print_colors?: number | null
          print_method?: string | null
          print_status?: string
          print_unit_price?: number
          product_ref_id?: string | null
          setup_fee?: number
          source?: string
          subtotal?: number
          unidad?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formal_quote_items_formal_quote_id_fkey"
            columns: ["formal_quote_id"]
            isOneToOne: false
            referencedRelation: "formal_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "formal_quote_items_parent_item_id_fkey"
            columns: ["parent_item_id"]
            isOneToOne: false
            referencedRelation: "formal_quote_items"
            referencedColumns: ["id"]
          },
        ]
      }
      formal_quote_print_job_components: {
        Row: {
          amount_mxn: number
          applies: boolean
          component_type: string
          condition_note: string | null
          created_at: string
          description: string | null
          id: string
          include_in_customer_price: boolean
          is_conditional: boolean
          is_manual: boolean
          is_visible_to_client: boolean
          label: string
          print_job_id: string
          quantity: number | null
          sort_order: number
          unit_cost_mxn: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_mxn?: number
          applies?: boolean
          component_type: string
          condition_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          include_in_customer_price?: boolean
          is_conditional?: boolean
          is_manual?: boolean
          is_visible_to_client?: boolean
          label: string
          print_job_id: string
          quantity?: number | null
          sort_order?: number
          unit_cost_mxn?: number | null
          updated_at?: string
        }
        Update: {
          amount_mxn?: number
          applies?: boolean
          component_type?: string
          condition_note?: string | null
          created_at?: string
          description?: string | null
          id?: string
          include_in_customer_price?: boolean
          is_conditional?: boolean
          is_manual?: boolean
          is_visible_to_client?: boolean
          label?: string
          print_job_id?: string
          quantity?: number | null
          sort_order?: number
          unit_cost_mxn?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formal_quote_print_job_components_print_job_id_fkey"
            columns: ["print_job_id"]
            isOneToOne: false
            referencedRelation: "formal_quote_print_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      formal_quote_print_job_items: {
        Row: {
          allocation_amount_mxn: number | null
          allocation_mode: string
          formal_quote_item_id: string
          id: string
          print_job_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          allocation_amount_mxn?: number | null
          allocation_mode?: string
          formal_quote_item_id: string
          id?: string
          print_job_id: string
          quantity: number
        }
        Update: {
          allocation_amount_mxn?: number | null
          allocation_mode?: string
          formal_quote_item_id?: string
          id?: string
          print_job_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "formal_quote_print_job_items_formal_quote_item_id_fkey"
            columns: ["formal_quote_item_id"]
            isOneToOne: false
            referencedRelation: "formal_quote_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "formal_quote_print_job_items_print_job_id_fkey"
            columns: ["print_job_id"]
            isOneToOne: false
            referencedRelation: "formal_quote_print_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      formal_quote_print_jobs: {
        Row: {
          calculation_snapshot: NonNullable<Json>
          created_at: string
          customer_print_price_mxn: number | null
          customer_unit_price_mxn: number | null
          formal_quote_id: string
          id: string
          internal_print_cost_mxn: number | null
          job_label: string
          logistics_fee_default_mxn: number
          logistics_fee_mxn: number
          logistics_override_reason: string | null
          override_reason: string | null
          position: number
          pricing_status: string
          print_colors: number | null
          print_method_id: string | null
          print_method_name_snapshot: string | null
          print_positions: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calculation_snapshot?: NonNullable<Json>
          created_at?: string
          customer_print_price_mxn?: number | null
          customer_unit_price_mxn?: number | null
          formal_quote_id: string
          id?: string
          internal_print_cost_mxn?: number | null
          job_label?: string
          logistics_fee_default_mxn?: number
          logistics_fee_mxn?: number
          logistics_override_reason?: string | null
          override_reason?: string | null
          position?: number
          pricing_status?: string
          print_colors?: number | null
          print_method_id?: string | null
          print_method_name_snapshot?: string | null
          print_positions?: number | null
          updated_at?: string
        }
        Update: {
          calculation_snapshot?: NonNullable<Json>
          created_at?: string
          customer_print_price_mxn?: number | null
          customer_unit_price_mxn?: number | null
          formal_quote_id?: string
          id?: string
          internal_print_cost_mxn?: number | null
          job_label?: string
          logistics_fee_default_mxn?: number
          logistics_fee_mxn?: number
          logistics_override_reason?: string | null
          override_reason?: string | null
          position?: number
          pricing_status?: string
          print_colors?: number | null
          print_method_id?: string | null
          print_method_name_snapshot?: string | null
          print_positions?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formal_quote_print_jobs_formal_quote_id_fkey"
            columns: ["formal_quote_id"]
            isOneToOne: false
            referencedRelation: "formal_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "formal_quote_print_jobs_print_method_id_fkey"
            columns: ["print_method_id"]
            isOneToOne: false
            referencedRelation: "print_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      formal_quotes: {
        Row: {
          accepted_at: string | null
          advisor_snapshot: Json | null
          assigned_to: string | null
          bank_account_snapshot: Json | null
          cliente: NonNullable<Json>
          company_snapshot: Json | null
          condiciones_entrega: string | null
          condiciones_pago: string | null
          cotizacion_lead_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          folio: string
          id: string
          issued_at: string | null
          logistics_fee_mxn: number | null
          logistics_job_count: number | null
          notas_internas: string | null
          notas_publicas: string | null
          price_override_mxn: number | null
          price_override_reason: string | null
          print_engine_snapshot: Json | null
          rejected_at: string | null
          sent_at: string | null
          status: string
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          advisor_snapshot?: Json | null
          assigned_to?: string | null
          bank_account_snapshot?: Json | null
          cliente?: NonNullable<Json>
          company_snapshot?: Json | null
          condiciones_entrega?: string | null
          condiciones_pago?: string | null
          cotizacion_lead_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          folio?: string
          id?: string
          issued_at?: string | null
          logistics_fee_mxn?: number | null
          logistics_job_count?: number | null
          notas_internas?: string | null
          notas_publicas?: string | null
          price_override_mxn?: number | null
          price_override_reason?: string | null
          print_engine_snapshot?: Json | null
          rejected_at?: string | null
          sent_at?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          valid_until?: string
        }
        Update: {
          accepted_at?: string | null
          advisor_snapshot?: Json | null
          assigned_to?: string | null
          bank_account_snapshot?: Json | null
          cliente?: NonNullable<Json>
          company_snapshot?: Json | null
          condiciones_entrega?: string | null
          condiciones_pago?: string | null
          cotizacion_lead_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          folio?: string
          id?: string
          issued_at?: string | null
          logistics_fee_mxn?: number | null
          logistics_job_count?: number | null
          notas_internas?: string | null
          notas_publicas?: string | null
          price_override_mxn?: number | null
          price_override_reason?: string | null
          print_engine_snapshot?: Json | null
          rejected_at?: string | null
          sent_at?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "formal_quotes_cotizacion_lead_id_fkey"
            columns: ["cotizacion_lead_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_candidates: {
        Row: {
          activated_at: string | null
          api_complete: boolean
          api_completed_at: string | null
          api_duplicate_record_count: number | null
          api_expected_source_fingerprint: string | null
          api_fingerprint_version: number | null
          api_record_count: number | null
          api_source_fingerprint: string | null
          api_unique_variant_count: number | null
          base_generation_id: string
          catalog_generation_id: string
          certified_at: string | null
          created_at: string
          cycle_run_id: string | null
          factor: number
          id: string
          policy_key: string
          policy_version: string
          provider_id: string
          rolled_back_at: string | null
          rule_set_id: string
          status: string
          updated_at: string
          validation_report: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          api_complete?: boolean
          api_completed_at?: string | null
          api_duplicate_record_count?: number | null
          api_expected_source_fingerprint?: string | null
          api_fingerprint_version?: number | null
          api_record_count?: number | null
          api_source_fingerprint?: string | null
          api_unique_variant_count?: number | null
          base_generation_id: string
          catalog_generation_id: string
          certified_at?: string | null
          created_at?: string
          cycle_run_id?: string | null
          factor?: number
          id?: string
          policy_key?: string
          policy_version?: string
          provider_id: string
          rolled_back_at?: string | null
          rule_set_id: string
          status?: string
          updated_at?: string
          validation_report?: NonNullable<Json>
        }
        Update: {
          activated_at?: string | null
          api_complete?: boolean
          api_completed_at?: string | null
          api_duplicate_record_count?: number | null
          api_expected_source_fingerprint?: string | null
          api_fingerprint_version?: number | null
          api_record_count?: number | null
          api_source_fingerprint?: string | null
          api_unique_variant_count?: number | null
          base_generation_id?: string
          catalog_generation_id?: string
          certified_at?: string | null
          created_at?: string
          cycle_run_id?: string | null
          factor?: number
          id?: string
          policy_key?: string
          policy_version?: string
          provider_id?: string
          rolled_back_at?: string | null
          rule_set_id?: string
          status?: string
          updated_at?: string
          validation_report?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_candidates_base_generation_id_fkey"
            columns: ["base_generation_id"]
            isOneToOne: false
            referencedRelation: "catalog_price_cache_v2_generations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_candidates_catalog_generation_id_fkey"
            columns: ["catalog_generation_id"]
            isOneToOne: true
            referencedRelation: "catalog_price_cache_v2_generations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_candidates_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_candidates_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_capture_v2_rows: {
        Row: {
          candidate_id: string
          ordinal: number
          source_items: NonNullable<Json>
          variant_key: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          ordinal: number
          source_items: NonNullable<Json>
          variant_key: string
        }
        Update: {
          candidate_id?: string
          ordinal?: number
          source_items?: NonNullable<Json>
          variant_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_capture_v2_rows_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_capture_v2_sessions"
            referencedColumns: ["candidate_id"]
          },
        ]
      }
      forpromotional_atomic_capture_v2_sessions: {
        Row: {
          candidate_id: string
          chunk_hashes: NonNullable<Json>
          claim_id: string
          created_at: string
          finalized: boolean
          fingerprint: string
          manifest: NonNullable<Json>
          record_count: number
          unique_count: number
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          chunk_hashes?: NonNullable<Json>
          claim_id: string
          created_at?: string
          finalized?: boolean
          fingerprint: string
          manifest: NonNullable<Json>
          record_count: number
          unique_count: number
        }
        Update: {
          candidate_id?: string
          chunk_hashes?: NonNullable<Json>
          claim_id?: string
          created_at?: string
          finalized?: boolean
          fingerprint?: string
          manifest?: NonNullable<Json>
          record_count?: number
          unique_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_capture_v2_sessions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_cost_shadow: {
        Row: {
          api_seen_at: string
          candidate_id: string
          commercial_mode: string
          control_data: NonNullable<Json>
          created_at: string
          currency: string
          factor: number
          fingerprint_version: number | null
          id: string
          offer_id: string
          product_id: string
          provider_sku: string
          scale_id: string
          source_field: string
          source_fingerprint: string | null
          stock_id: string
          stock_qty: number
          stock_status: string
          supplier_moq: number
          unit_cost: number
          updated_at: string
          variant_sku: string
        }
        ComputedFields: never
        Insert: {
          api_seen_at: string
          candidate_id: string
          commercial_mode: string
          control_data?: NonNullable<Json>
          created_at?: string
          currency?: string
          factor?: number
          fingerprint_version?: number | null
          id?: string
          offer_id: string
          product_id: string
          provider_sku: string
          scale_id: string
          source_field: string
          source_fingerprint?: string | null
          stock_id: string
          stock_qty: number
          stock_status: string
          supplier_moq: number
          unit_cost: number
          updated_at?: string
          variant_sku: string
        }
        Update: {
          api_seen_at?: string
          candidate_id?: string
          commercial_mode?: string
          control_data?: NonNullable<Json>
          created_at?: string
          currency?: string
          factor?: number
          fingerprint_version?: number | null
          id?: string
          offer_id?: string
          product_id?: string
          provider_sku?: string
          scale_id?: string
          source_field?: string
          source_fingerprint?: string | null
          stock_id?: string
          stock_qty?: number
          stock_status?: string
          supplier_moq?: number
          unit_cost?: number
          updated_at?: string
          variant_sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_cost_shadow_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_cost_shadow_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_cost_shadow_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_cost_shadow_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_cost_shadow_scale_id_fkey"
            columns: ["scale_id"]
            isOneToOne: false
            referencedRelation: "producto_precio_escalas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_cost_shadow_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_cycle_runs: {
        Row: {
          candidate_id: string | null
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          result: NonNullable<Json>
          started_at: string
          status: string
          trigger: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          candidate_id?: string | null
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key: string
          result?: NonNullable<Json>
          started_at?: string
          status?: string
          trigger?: string
          updated_at?: string
        }
        Update: {
          candidate_id?: string | null
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          result?: NonNullable<Json>
          started_at?: string
          status?: string
          trigger?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_cycle_runs_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_cycle_state: {
        Row: {
          automatic_enabled: boolean
          last_attempt_at: string | null
          last_error: string | null
          last_failure_at: string | null
          last_success_at: string | null
          provider_code: string
          stale_after: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automatic_enabled?: boolean
          last_attempt_at?: string | null
          last_error?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          provider_code: string
          stale_after?: string
          status?: string
          updated_at?: string
        }
        Update: {
          automatic_enabled?: boolean
          last_attempt_at?: string | null
          last_error?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          provider_code?: string
          stale_after?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      forpromotional_atomic_daily_policy_backup: {
        Row: {
          daily_stale_after: string
          function_hashes: NonNullable<Json>
          previous_stale_after: string
          recorded_at: string
          singleton: boolean
          table_hashes: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          daily_stale_after: string
          function_hashes?: NonNullable<Json>
          previous_stale_after: string
          recorded_at?: string
          singleton: boolean
          table_hashes?: NonNullable<Json>
        }
        Update: {
          daily_stale_after?: string
          function_hashes?: NonNullable<Json>
          previous_stale_after?: string
          recorded_at?: string
          singleton?: boolean
          table_hashes?: NonNullable<Json>
        }
        Relationships: []
      }
      forpromotional_atomic_exceptions: {
        Row: {
          candidate_id: string
          created_at: string
          details: NonNullable<Json>
          fingerprint_version: number | null
          id: string
          provider_sku: string
          reason: string
          source_fingerprint: string | null
          updated_at: string
          variant_key: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          details?: NonNullable<Json>
          fingerprint_version?: number | null
          id?: string
          provider_sku: string
          reason: string
          source_fingerprint?: string | null
          updated_at?: string
          variant_key: string
        }
        Update: {
          candidate_id?: string
          created_at?: string
          details?: NonNullable<Json>
          fingerprint_version?: number | null
          id?: string
          provider_sku?: string
          reason?: string
          source_fingerprint?: string | null
          updated_at?: string
          variant_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_exceptions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_local_absences: {
        Row: {
          base_sku_absent: boolean
          candidate_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          id: string
          offer_id: string
          provider_sku: string
          public_mapping_count: number
          public_product_ids: string[]
          resolution_status: string
          updated_at: string
          variant_sku: string
        }
        ComputedFields: never
        Insert: {
          base_sku_absent: boolean
          candidate_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          id?: string
          offer_id: string
          provider_sku: string
          public_mapping_count?: number
          public_product_ids?: string[]
          resolution_status?: string
          updated_at?: string
          variant_sku: string
        }
        Update: {
          base_sku_absent?: boolean
          candidate_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          id?: string
          offer_id?: string
          provider_sku?: string
          public_mapping_count?: number
          public_product_ids?: string[]
          resolution_status?: string
          updated_at?: string
          variant_sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_local_absences_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_local_absences_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_restore_meta: {
        Row: {
          candidate_id: string
          created_at: string
          old_factor: number
          old_generation_id: string
          old_policy_enabled: boolean
          old_policy_row: Json | null
          old_policy_version: string | null
          old_release_id: string
          old_release_row: Json | null
          old_rule_notes: string | null
          old_rule_row: Json | null
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          old_factor: number
          old_generation_id: string
          old_policy_enabled: boolean
          old_policy_row?: Json | null
          old_policy_version?: string | null
          old_release_id: string
          old_release_row?: Json | null
          old_rule_notes?: string | null
          old_rule_row?: Json | null
        }
        Update: {
          candidate_id?: string
          created_at?: string
          old_factor?: number
          old_generation_id?: string
          old_policy_enabled?: boolean
          old_policy_row?: Json | null
          old_policy_version?: string | null
          old_release_id?: string
          old_release_row?: Json | null
          old_rule_notes?: string | null
          old_rule_row?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_restore_meta_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_restore_meta_old_generation_id_fkey"
            columns: ["old_generation_id"]
            isOneToOne: false
            referencedRelation: "catalog_price_cache_v2_generations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_restore_meta_old_release_id_fkey"
            columns: ["old_release_id"]
            isOneToOne: false
            referencedRelation: "catalog_price_v2_releases"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_restore_rows: {
        Row: {
          candidate_id: string
          old_currency: string
          old_scale_row: Json | null
          old_source_field: string
          old_stock_qty: number
          old_stock_row: Json | null
          old_stock_status: string
          old_unit_cost: number
          scale_id: string
          stock_id: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          old_currency: string
          old_scale_row?: Json | null
          old_source_field: string
          old_stock_qty: number
          old_stock_row?: Json | null
          old_stock_status: string
          old_unit_cost: number
          scale_id: string
          stock_id: string
        }
        Update: {
          candidate_id?: string
          old_currency?: string
          old_scale_row?: Json | null
          old_source_field?: string
          old_stock_qty?: number
          old_stock_row?: Json | null
          old_stock_status?: string
          old_unit_cost?: number
          scale_id?: string
          stock_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_restore_rows_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_restore_rows_scale_id_fkey"
            columns: ["scale_id"]
            isOneToOne: false
            referencedRelation: "producto_precio_escalas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_restore_rows_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_snapshot_variants: {
        Row: {
          api_occurrences: number
          candidate_id: string
          fingerprint_version: number
          source_fingerprint: string
          variant_hash: string
          variant_key: string
        }
        ComputedFields: never
        Insert: {
          api_occurrences: number
          candidate_id: string
          fingerprint_version: number
          source_fingerprint: string
          variant_hash: string
          variant_key: string
        }
        Update: {
          api_occurrences?: number
          candidate_id?: string
          fingerprint_version?: number
          source_fingerprint?: string
          variant_hash?: string
          variant_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_snapshot_variants_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_source_claims: {
        Row: {
          candidate_id: string
          claim_id: string
          claimed_at: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          claim_id?: string
          claimed_at?: string
        }
        Update: {
          candidate_id?: string
          claim_id?: string
          claimed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_source_claims_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_source_snapshot_rows: {
        Row: {
          candidate_id: string
          ordinal: number
          source_items: NonNullable<Json>
          variant_key: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          ordinal: number
          source_items: NonNullable<Json>
          variant_key: string
        }
        Update: {
          candidate_id?: string
          ordinal?: number
          source_items?: NonNullable<Json>
          variant_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_source_snapshot_rows_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_source_snapshots"
            referencedColumns: ["candidate_id"]
          },
        ]
      }
      forpromotional_atomic_source_snapshots: {
        Row: {
          candidate_id: string
          capture_payload_hash: string
          captured_at: string
          claim_id: string
          completed_at: string | null
          duplicate_count: number
          fingerprint_version: number
          record_count: number
          source_fingerprint: string
          unique_count: number
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          capture_payload_hash: string
          captured_at?: string
          claim_id: string
          completed_at?: string | null
          duplicate_count: number
          fingerprint_version: number
          record_count: number
          source_fingerprint: string
          unique_count: number
        }
        Update: {
          candidate_id?: string
          capture_payload_hash?: string
          captured_at?: string
          claim_id?: string
          completed_at?: string | null
          duplicate_count?: number
          fingerprint_version?: number
          record_count?: number
          source_fingerprint?: string
          unique_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_source_snapshots_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_atomic_variant_shadow: {
        Row: {
          api_occurrences: number
          api_seen_at: string
          candidate_id: string
          categories: string[]
          commercial_mode: string | null
          control_data: NonNullable<Json>
          created_at: string
          fingerprint_version: number | null
          id: string
          offer_id: string | null
          product_id: string | null
          provider_sku: string
          publication_state: string
          scale_id: string | null
          source_field: string | null
          source_fingerprint: string | null
          stock_id: string | null
          stock_qty: number | null
          stock_status: string | null
          subcategories: string[]
          unit_cost: number | null
          updated_at: string
          variant_key: string
          variant_sku: string
        }
        ComputedFields: never
        Insert: {
          api_occurrences?: number
          api_seen_at: string
          candidate_id: string
          categories?: string[]
          commercial_mode?: string | null
          control_data?: NonNullable<Json>
          created_at?: string
          fingerprint_version?: number | null
          id?: string
          offer_id?: string | null
          product_id?: string | null
          provider_sku: string
          publication_state: string
          scale_id?: string | null
          source_field?: string | null
          source_fingerprint?: string | null
          stock_id?: string | null
          stock_qty?: number | null
          stock_status?: string | null
          subcategories?: string[]
          unit_cost?: number | null
          updated_at?: string
          variant_key: string
          variant_sku: string
        }
        Update: {
          api_occurrences?: number
          api_seen_at?: string
          candidate_id?: string
          categories?: string[]
          commercial_mode?: string | null
          control_data?: NonNullable<Json>
          created_at?: string
          fingerprint_version?: number | null
          id?: string
          offer_id?: string | null
          product_id?: string | null
          provider_sku?: string
          publication_state?: string
          scale_id?: string | null
          source_field?: string | null
          source_fingerprint?: string | null
          stock_id?: string | null
          stock_qty?: number | null
          stock_status?: string | null
          subcategories?: string[]
          unit_cost?: number | null
          updated_at?: string
          variant_key?: string
          variant_sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_atomic_variant_shadow_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_variant_shadow_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_variant_shadow_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_variant_shadow_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_variant_shadow_scale_id_fkey"
            columns: ["scale_id"]
            isOneToOne: false
            referencedRelation: "producto_precio_escalas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_atomic_variant_shadow_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_stock"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_certification_v3_installation: {
        Row: {
          contract: string
          function_hashes: NonNullable<Json>
          installation_id: string
          installed_at: string
          manifest_schema_hash: string | null
          rolled_back_at: string | null
          trigger_hashes: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          contract: string
          function_hashes?: NonNullable<Json>
          installation_id?: string
          installed_at?: string
          manifest_schema_hash?: string | null
          rolled_back_at?: string | null
          trigger_hashes?: NonNullable<Json>
        }
        Update: {
          contract?: string
          function_hashes?: NonNullable<Json>
          installation_id?: string
          installed_at?: string
          manifest_schema_hash?: string | null
          rolled_back_at?: string | null
          trigger_hashes?: NonNullable<Json>
        }
        Relationships: []
      }
      forpromotional_suspension_batches: {
        Row: {
          actor_id: string
          candidate_id: string
          created_at: string
          evidence_ref: string
          evidence_valid_until: string
          flag_before: NonNullable<Json>
          id: string
          new_cache_sha256: string | null
          new_generation_id: string
          new_release_after: Json | null
          new_release_id: string
          old_cache_sha256: string
          old_generation_id: string
          old_release_after: Json | null
          old_release_before: NonNullable<Json>
          old_release_id: string
          reason: string
          recovery_candidate_id: string | null
          restore_reason: string | null
          restored_at: string | null
          restored_by: string | null
          resume_evidence_ref: string | null
          resume_evidence_sha256: string | null
          resume_generation_id: string | null
          resume_release_id: string | null
          resume_valid_until: string | null
          rule_before: NonNullable<Json>
          scope_sha256: string
          source_sha256: string
          status: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          candidate_id: string
          created_at?: string
          evidence_ref: string
          evidence_valid_until: string
          flag_before: NonNullable<Json>
          id?: string
          new_cache_sha256?: string | null
          new_generation_id: string
          new_release_after?: Json | null
          new_release_id: string
          old_cache_sha256: string
          old_generation_id: string
          old_release_after?: Json | null
          old_release_before: NonNullable<Json>
          old_release_id: string
          reason: string
          recovery_candidate_id?: string | null
          restore_reason?: string | null
          restored_at?: string | null
          restored_by?: string | null
          resume_evidence_ref?: string | null
          resume_evidence_sha256?: string | null
          resume_generation_id?: string | null
          resume_release_id?: string | null
          resume_valid_until?: string | null
          rule_before: NonNullable<Json>
          scope_sha256: string
          source_sha256: string
          status: string
        }
        Update: {
          actor_id?: string
          candidate_id?: string
          created_at?: string
          evidence_ref?: string
          evidence_valid_until?: string
          flag_before?: NonNullable<Json>
          id?: string
          new_cache_sha256?: string | null
          new_generation_id?: string
          new_release_after?: Json | null
          new_release_id?: string
          old_cache_sha256?: string
          old_generation_id?: string
          old_release_after?: Json | null
          old_release_before?: NonNullable<Json>
          old_release_id?: string
          reason?: string
          recovery_candidate_id?: string | null
          restore_reason?: string | null
          restored_at?: string | null
          restored_by?: string | null
          resume_evidence_ref?: string | null
          resume_evidence_sha256?: string | null
          resume_generation_id?: string | null
          resume_release_id?: string | null
          resume_valid_until?: string | null
          rule_before?: NonNullable<Json>
          scope_sha256?: string
          source_sha256?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_suspension_batches_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: true
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_suspension_batches_recovery_candidate_id_fkey"
            columns: ["recovery_candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_suspension_offers: {
        Row: {
          batch_id: string
          mapping_before: NonNullable<Json>
          offer_after: Json | null
          offer_before: NonNullable<Json>
          offer_id: string
          offer_resumed: Json | null
          provider_sku: string
          recovery_id: string | null
          resume_scale_after: Json | null
          resume_scale_before: Json | null
          resume_stock_after: Json | null
          resume_stock_before: Json | null
          resumed_at: string | null
          variant_sku: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          mapping_before: NonNullable<Json>
          offer_after?: Json | null
          offer_before: NonNullable<Json>
          offer_id: string
          offer_resumed?: Json | null
          provider_sku: string
          recovery_id?: string | null
          resume_scale_after?: Json | null
          resume_scale_before?: Json | null
          resume_stock_after?: Json | null
          resume_stock_before?: Json | null
          resumed_at?: string | null
          variant_sku: string
        }
        Update: {
          batch_id?: string
          mapping_before?: NonNullable<Json>
          offer_after?: Json | null
          offer_before?: NonNullable<Json>
          offer_id?: string
          offer_resumed?: Json | null
          provider_sku?: string
          recovery_id?: string | null
          resume_scale_after?: Json | null
          resume_scale_before?: Json | null
          resume_stock_after?: Json | null
          resume_stock_before?: Json | null
          resumed_at?: string | null
          variant_sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_suspension_offers_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_suspension_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_suspension_offers_recovery_id_fkey"
            columns: ["recovery_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_suspension_recoveries"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_suspension_products: {
        Row: {
          batch_id: string
          cache_after: Json | null
          cache_resumed: Json | null
          product_id: string
          status_after: Json | null
          status_before: Json | null
          status_id: string | null
          status_resumed: Json | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          cache_after?: Json | null
          cache_resumed?: Json | null
          product_id: string
          status_after?: Json | null
          status_before?: Json | null
          status_id?: string | null
          status_resumed?: Json | null
        }
        Update: {
          batch_id?: string
          cache_after?: Json | null
          cache_resumed?: Json | null
          product_id?: string
          status_after?: Json | null
          status_before?: Json | null
          status_id?: string | null
          status_resumed?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_suspension_products_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_suspension_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_suspension_recoveries: {
        Row: {
          actor_id: string
          batch_id: string
          candidate_id: string
          created_at: string
          evidence_ref: string
          evidence_valid_until: string
          id: string
          new_generation_id: string
          new_release_id: string
          offer_ids: string[]
          old_release_id: string
          reason: string
          source_sha256: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          batch_id: string
          candidate_id: string
          created_at?: string
          evidence_ref: string
          evidence_valid_until: string
          id?: string
          new_generation_id: string
          new_release_id: string
          offer_ids: string[]
          old_release_id: string
          reason: string
          source_sha256: string
        }
        Update: {
          actor_id?: string
          batch_id?: string
          candidate_id?: string
          created_at?: string
          evidence_ref?: string
          evidence_valid_until?: string
          id?: string
          new_generation_id?: string
          new_release_id?: string
          offer_ids?: string[]
          old_release_id?: string
          reason?: string
          source_sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_suspension_recoveries_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_suspension_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forpromotional_suspension_recoveries_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_atomic_candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      forpromotional_suspension_recovery_products: {
        Row: {
          cache_after: Json | null
          cache_before: Json | null
          product_id: string
          recovery_id: string
          status_after: Json | null
          status_before: Json | null
        }
        ComputedFields: never
        Insert: {
          cache_after?: Json | null
          cache_before?: Json | null
          product_id: string
          recovery_id: string
          status_after?: Json | null
          status_before?: Json | null
        }
        Update: {
          cache_after?: Json | null
          cache_before?: Json | null
          product_id?: string
          recovery_id?: string
          status_after?: Json | null
          status_before?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "forpromotional_suspension_recovery_products_recovery_id_fkey"
            columns: ["recovery_id"]
            isOneToOne: false
            referencedRelation: "forpromotional_suspension_recoveries"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_activation_original_functions_v1: {
        Row: {
          created_at: string
          original_definition: string
          original_md5: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          original_definition: string
          original_md5: string
          singleton?: boolean
        }
        Update: {
          created_at?: string
          original_definition?: string
          original_md5?: string
          singleton?: boolean
        }
        Relationships: []
      }
      g4_price_generation_candidate_rows_v1: {
        Row: {
          acquisition_cost_mxn: number
          calculation_version: string
          candidate_id: string
          created_at: string
          currency: string
          evidence_id: string
          evidence_version_ref: string
          id: string
          minimum_quantity: number
          observed_at: string
          offer_id: string
          product_id: string
          provider_sku: string
          source_document_id: string
          source_document_sha256: string
          subtotal_mxn: number
          supplier_moq: number
          tax_included: boolean
          unit_price_mxn: number
        }
        ComputedFields: never
        Insert: {
          acquisition_cost_mxn: number
          calculation_version: string
          candidate_id: string
          created_at?: string
          currency: string
          evidence_id: string
          evidence_version_ref: string
          id?: string
          minimum_quantity: number
          observed_at: string
          offer_id: string
          product_id: string
          provider_sku: string
          source_document_id: string
          source_document_sha256: string
          subtotal_mxn: number
          supplier_moq: number
          tax_included?: boolean
          unit_price_mxn: number
        }
        Update: {
          acquisition_cost_mxn?: number
          calculation_version?: string
          candidate_id?: string
          created_at?: string
          currency?: string
          evidence_id?: string
          evidence_version_ref?: string
          id?: string
          minimum_quantity?: number
          observed_at?: string
          offer_id?: string
          product_id?: string
          provider_sku?: string
          source_document_id?: string
          source_document_sha256?: string
          subtotal_mxn?: number
          supplier_moq?: number
          tax_included?: boolean
          unit_price_mxn?: number
        }
        Relationships: [
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v1_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "g4_price_generation_candidates_v1"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v1_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v1_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v1_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_price_generation_candidate_rows_v2_shadow: {
        Row: {
          acquisition_cost_mxn: number | null
          calculation_version: string
          candidate_id: string
          currency: string
          evidence_id: string | null
          evidence_version_ref: string | null
          id: string
          minimum_quantity: number | null
          observed_at: string | null
          offer_id: string
          product_id: string
          provider_id: string
          provider_sku: string
          runtime_verified: boolean
          source_document_id: string | null
          source_document_sha256: string | null
          status: string
          stock_eligible: boolean
          stock_quantity: number | null
          stock_updated_at: string | null
          subtotal_mxn: number | null
          supplier_moq: number | null
          tax_included: boolean
          terminal_cost_mxn: number | null
          unit_price_mxn: number | null
          warning_code: string | null
        }
        ComputedFields: never
        Insert: {
          acquisition_cost_mxn?: number | null
          calculation_version: string
          candidate_id: string
          currency?: string
          evidence_id?: string | null
          evidence_version_ref?: string | null
          id?: string
          minimum_quantity?: number | null
          observed_at?: string | null
          offer_id: string
          product_id: string
          provider_id: string
          provider_sku: string
          runtime_verified?: boolean
          source_document_id?: string | null
          source_document_sha256?: string | null
          status: string
          stock_eligible?: boolean
          stock_quantity?: number | null
          stock_updated_at?: string | null
          subtotal_mxn?: number | null
          supplier_moq?: number | null
          tax_included?: boolean
          terminal_cost_mxn?: number | null
          unit_price_mxn?: number | null
          warning_code?: string | null
        }
        Update: {
          acquisition_cost_mxn?: number | null
          calculation_version?: string
          candidate_id?: string
          currency?: string
          evidence_id?: string | null
          evidence_version_ref?: string | null
          id?: string
          minimum_quantity?: number | null
          observed_at?: string | null
          offer_id?: string
          product_id?: string
          provider_id?: string
          provider_sku?: string
          runtime_verified?: boolean
          source_document_id?: string | null
          source_document_sha256?: string | null
          status?: string
          stock_eligible?: boolean
          stock_quantity?: number | null
          stock_updated_at?: string | null
          subtotal_mxn?: number | null
          supplier_moq?: number | null
          tax_included?: boolean
          terminal_cost_mxn?: number | null
          unit_price_mxn?: number | null
          warning_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v2_s_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v2_shadow_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "g4_price_generation_candidates_v2_shadow"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v2_shadow_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "g4_price_generation_candidate_rows_v2_shadow_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_price_generation_candidates_v1: {
        Row: {
          created_at: string
          evidence_count: number
          generation_key: string
          global_release_generation_id: string | null
          global_release_untouched: boolean
          id: string
          product_count: number
          provider_code: string
          public_generation_id: string | null
          release_approved_at: string | null
          release_approved_by: string | null
          rule_set_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence_count?: number
          generation_key: string
          global_release_generation_id?: string | null
          global_release_untouched?: boolean
          id?: string
          product_count?: number
          provider_code?: string
          public_generation_id?: string | null
          release_approved_at?: string | null
          release_approved_by?: string | null
          rule_set_id: string
          status: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          evidence_count?: number
          generation_key?: string
          global_release_generation_id?: string | null
          global_release_untouched?: boolean
          id?: string
          product_count?: number
          provider_code?: string
          public_generation_id?: string | null
          release_approved_at?: string | null
          release_approved_by?: string | null
          rule_set_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "g4_price_generation_candidates_v1_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_price_generation_candidates_v2_shadow: {
        Row: {
          calculation_version: string
          created_at: string
          evidence_count: number
          generation_key: string
          id: string
          product_count: number
          provider_code: string
          public_release_untouched: boolean
          rule_set_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          calculation_version: string
          created_at?: string
          evidence_count?: number
          generation_key: string
          id?: string
          product_count?: number
          provider_code: string
          public_release_untouched?: boolean
          rule_set_id: string
          status: string
        }
        Update: {
          calculation_version?: string
          created_at?: string
          evidence_count?: number
          generation_key?: string
          id?: string
          product_count?: number
          provider_code?: string
          public_release_untouched?: boolean
          rule_set_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "g4_price_generation_candidates_v2_shadow_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_v2_competitive_segments_shadow: {
        Row: {
          competitor_code: string
          evidence_class: string
          id: string
          max_qty: number | null
          min_qty: number
          observed_at: string | null
          provider_sku: string
          releaseable: boolean
          source_document_sha256: string | null
          source_evidence_id: string | null
          unit_price_mxn: number
        }
        ComputedFields: never
        Insert: {
          competitor_code: string
          evidence_class: string
          id?: string
          max_qty?: number | null
          min_qty: number
          observed_at?: string | null
          provider_sku: string
          releaseable?: boolean
          source_document_sha256?: string | null
          source_evidence_id?: string | null
          unit_price_mxn: number
        }
        Update: {
          competitor_code?: string
          evidence_class?: string
          id?: string
          max_qty?: number | null
          min_qty?: number
          observed_at?: string | null
          provider_sku?: string
          releaseable?: boolean
          source_document_sha256?: string | null
          source_evidence_id?: string | null
          unit_price_mxn?: number
        }
        Relationships: [
          {
            foreignKeyName: "g4_v2_competitive_segments_shadow_source_evidence_id_fkey"
            columns: ["source_evidence_id"]
            isOneToOne: false
            referencedRelation: "catalog_source_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_v2_generation_blockers_shadow: {
        Row: {
          candidate_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          provider_sku: string
          warning_code: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          provider_sku: string
          warning_code: string
        }
        Update: {
          candidate_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          provider_sku?: string
          warning_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "g4_v2_generation_blockers_shadow_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "g4_price_generation_candidates_v2_shadow"
            referencedColumns: ["id"]
          },
        ]
      }
      g4_v2_policy_anchors_shadow: {
        Row: {
          calculation_version: string
          enabled: boolean
          epsilon: number
          global_undercut_mxn: number
          minimum_order_before_tax: number
          policy_key: string
          reference_cost_mxn: number
          reference_prices: number[]
          releaseable: boolean
          threshold_costs: number[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calculation_version: string
          enabled?: boolean
          epsilon: number
          global_undercut_mxn: number
          minimum_order_before_tax: number
          policy_key: string
          reference_cost_mxn: number
          reference_prices: number[]
          releaseable?: boolean
          threshold_costs: number[]
          updated_at?: string
        }
        Update: {
          calculation_version?: string
          enabled?: boolean
          epsilon?: number
          global_undercut_mxn?: number
          minimum_order_before_tax?: number
          policy_key?: string
          reference_cost_mxn?: number
          reference_prices?: number[]
          releaseable?: boolean
          threshold_costs?: number[]
          updated_at?: string
        }
        Relationships: []
      }
      g4_v2_runtime_contract_shadow: {
        Row: {
          contract_key: string
          eligibility_version: string | null
          enabled: boolean
          stock_freshness_hours: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contract_key: string
          eligibility_version?: string | null
          enabled?: boolean
          stock_freshness_hours?: number | null
          updated_at?: string
        }
        Update: {
          contract_key?: string
          eligibility_version?: string | null
          enabled?: boolean
          stock_freshness_hours?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      margin_tiers: {
        Row: {
          applies_to: string
          created_at: string
          id: string
          level_number: number
          multiplier: number
          notes: string | null
          provider_code: string | null
          rule_set_id: string
        }
        ComputedFields: never
        Insert: {
          applies_to?: string
          created_at?: string
          id?: string
          level_number: number
          multiplier: number
          notes?: string | null
          provider_code?: string | null
          rule_set_id: string
        }
        Update: {
          applies_to?: string
          created_at?: string
          id?: string
          level_number?: number
          multiplier?: number
          notes?: string | null
          provider_code?: string | null
          rule_set_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "margin_tiers_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_term_rules: {
        Row: {
          condition_type: string
          created_at: string
          deposit_percent: number
          id: string
          is_active: boolean
          name: string
          notes: string | null
          payment_due_stage: string
          requires_approval: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          condition_type: string
          created_at?: string
          deposit_percent: number
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          payment_due_stage?: string
          requires_approval?: boolean
          updated_at?: string
        }
        Update: {
          condition_type?: string
          created_at?: string
          deposit_percent?: number
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          payment_due_stage?: string
          requires_approval?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      pe_forpromotional_activation_backup_v1: {
        Row: {
          backup_key: string
          batch_rows: NonNullable<Json>
          captured_at: string
          cron_rows: NonNullable<Json>
          cursor_rows: NonNullable<Json>
          function_rows: NonNullable<Json>
          generation_rows: NonNullable<Json>
          legacy_price_cache_rows: NonNullable<Json>
          margin_tier_rows: NonNullable<Json>
          offer_rows: NonNullable<Json>
          policy_row: Json | null
          policy_table_preexisting: boolean
          provider_id: string
          provider_rows: NonNullable<Json>
          purchase_level_rows: NonNullable<Json>
          quote_rows: NonNullable<Json>
          quote_status: string
          raw_rows: NonNullable<Json>
          release_rows: NonNullable<Json>
          rule_rows: NonNullable<Json>
          rule_set_id: string
          rule_set_rows: NonNullable<Json>
          scale_rows: NonNullable<Json>
          shadow_rows: NonNullable<Json>
          status_rows: NonNullable<Json>
          stock_lock_rows: NonNullable<Json>
          stock_rows: NonNullable<Json>
          stock_run_item_rows: NonNullable<Json>
          stock_run_rows: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          backup_key: string
          batch_rows?: NonNullable<Json>
          captured_at: string
          cron_rows?: NonNullable<Json>
          cursor_rows?: NonNullable<Json>
          function_rows?: NonNullable<Json>
          generation_rows?: NonNullable<Json>
          legacy_price_cache_rows?: NonNullable<Json>
          margin_tier_rows?: NonNullable<Json>
          offer_rows?: NonNullable<Json>
          policy_row?: Json | null
          policy_table_preexisting?: boolean
          provider_id: string
          provider_rows?: NonNullable<Json>
          purchase_level_rows?: NonNullable<Json>
          quote_rows?: NonNullable<Json>
          quote_status?: string
          raw_rows?: NonNullable<Json>
          release_rows?: NonNullable<Json>
          rule_rows?: NonNullable<Json>
          rule_set_id: string
          rule_set_rows?: NonNullable<Json>
          scale_rows?: NonNullable<Json>
          shadow_rows?: NonNullable<Json>
          status_rows?: NonNullable<Json>
          stock_lock_rows?: NonNullable<Json>
          stock_rows?: NonNullable<Json>
          stock_run_item_rows?: NonNullable<Json>
          stock_run_rows?: NonNullable<Json>
        }
        Update: {
          backup_key?: string
          batch_rows?: NonNullable<Json>
          captured_at?: string
          cron_rows?: NonNullable<Json>
          cursor_rows?: NonNullable<Json>
          function_rows?: NonNullable<Json>
          generation_rows?: NonNullable<Json>
          legacy_price_cache_rows?: NonNullable<Json>
          margin_tier_rows?: NonNullable<Json>
          offer_rows?: NonNullable<Json>
          policy_row?: Json | null
          policy_table_preexisting?: boolean
          provider_id?: string
          provider_rows?: NonNullable<Json>
          purchase_level_rows?: NonNullable<Json>
          quote_rows?: NonNullable<Json>
          quote_status?: string
          raw_rows?: NonNullable<Json>
          release_rows?: NonNullable<Json>
          rule_rows?: NonNullable<Json>
          rule_set_id?: string
          rule_set_rows?: NonNullable<Json>
          scale_rows?: NonNullable<Json>
          shadow_rows?: NonNullable<Json>
          status_rows?: NonNullable<Json>
          stock_lock_rows?: NonNullable<Json>
          stock_rows?: NonNullable<Json>
          stock_run_item_rows?: NonNullable<Json>
          stock_run_rows?: NonNullable<Json>
        }
        Relationships: []
      }
      pe_g4_public_quote_original_v1: {
        Row: {
          captured_at: string
          original_definition: string
          original_md5: string
          original_owner: unknown
          original_proacl: unknown[] | null
          original_proconfig: string[] | null
          singleton: boolean
          wrapper_md5: string | null
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          original_definition: string
          original_md5: string
          original_owner: unknown
          original_proacl?: unknown[] | null
          original_proconfig?: string[] | null
          singleton?: boolean
          wrapper_md5?: string | null
        }
        Update: {
          captured_at?: string
          original_definition?: string
          original_md5?: string
          original_owner?: unknown
          original_proacl?: unknown[] | null
          original_proconfig?: string[] | null
          singleton?: boolean
          wrapper_md5?: string | null
        }
        Relationships: []
      }
      pricing_policy_flags: {
        Row: {
          enabled: boolean
          policy_key: string
          policy_version: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          policy_key: string
          policy_version: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          policy_key?: string
          policy_version?: string
          updated_at?: string
        }
        Relationships: []
      }
      pricing_rule_sets: {
        Row: {
          active_from: string
          active_until: string | null
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          active_from?: string
          active_until?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          version: string
        }
        Update: {
          active_from?: string
          active_until?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      print_categories: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          material_keywords: string[] | null
          name: string
          product_keywords: string[] | null
          technique_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          material_keywords?: string[] | null
          name: string
          product_keywords?: string[] | null
          technique_id?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          material_keywords?: string[] | null
          name?: string
          product_keywords?: string[] | null
          technique_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_categories_technique_id_fkey"
            columns: ["technique_id"]
            isOneToOne: false
            referencedRelation: "print_techniques"
            referencedColumns: ["id"]
          },
        ]
      }
      print_extra_charges: {
        Row: {
          amount: number
          applies_by_default: boolean
          category_id: string | null
          charge_unit: string
          code: string
          created_at: string
          id: string
          name: string
          notes: string | null
          requires_manual_review: boolean
          trigger_condition: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          applies_by_default?: boolean
          category_id?: string | null
          charge_unit: string
          code: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          requires_manual_review?: boolean
          trigger_condition?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          applies_by_default?: boolean
          category_id?: string | null
          charge_unit?: string
          code?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          requires_manual_review?: boolean
          trigger_condition?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_extra_charges_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "print_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      print_import_batches: {
        Row: {
          created_at: string
          id: string
          imported_by: string | null
          notes: string | null
          provider_code: string | null
          source_file: string | null
          source_name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          imported_by?: string | null
          notes?: string | null
          provider_code?: string | null
          source_file?: string | null
          source_name: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          imported_by?: string | null
          notes?: string | null
          provider_code?: string | null
          source_file?: string | null
          source_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      print_import_raw_rules: {
        Row: {
          additional_color_fixed_cost: number | null
          additional_color_unit_cost: number | null
          batch_id: string
          colors_max: number | null
          colors_min: number | null
          compatibility_status: string | null
          cost_model: string | null
          created_at: string
          extra_fixed_cost: number | null
          extra_unit_cost: number | null
          first_color_fixed_cost: number | null
          first_color_unit_cost: number | null
          fixed_cost: number | null
          id: string
          material: string | null
          max_qty: number | null
          method_code: string | null
          method_name: string | null
          min_qty: number | null
          minimum_billable_qty: number | null
          minimum_charge: number | null
          mold_cost: number | null
          negative_positive_cost: number | null
          negative_positive_cost_scope: string | null
          normalization_status: string
          notes_internal: string | null
          plate_cost: number | null
          plate_cost_scope: string | null
          positions_max: number | null
          positions_min: number | null
          print_area_max_cm2: number | null
          print_area_min_cm2: number | null
          product_category: string | null
          provider_code: string | null
          repack_unit_cost: number | null
          requires_manual_validation: boolean | null
          requires_negative_positive: boolean | null
          requires_plate: boolean | null
          requires_repack: boolean | null
          requires_setup: boolean | null
          setup_cost: number | null
          setup_cost_scope: string | null
          shape_type: string | null
          source_row: string | null
          source_section: string | null
          unit_cost: number | null
          validation_notes: string | null
        }
        ComputedFields: never
        Insert: {
          additional_color_fixed_cost?: number | null
          additional_color_unit_cost?: number | null
          batch_id: string
          colors_max?: number | null
          colors_min?: number | null
          compatibility_status?: string | null
          cost_model?: string | null
          created_at?: string
          extra_fixed_cost?: number | null
          extra_unit_cost?: number | null
          first_color_fixed_cost?: number | null
          first_color_unit_cost?: number | null
          fixed_cost?: number | null
          id?: string
          material?: string | null
          max_qty?: number | null
          method_code?: string | null
          method_name?: string | null
          min_qty?: number | null
          minimum_billable_qty?: number | null
          minimum_charge?: number | null
          mold_cost?: number | null
          negative_positive_cost?: number | null
          negative_positive_cost_scope?: string | null
          normalization_status?: string
          notes_internal?: string | null
          plate_cost?: number | null
          plate_cost_scope?: string | null
          positions_max?: number | null
          positions_min?: number | null
          print_area_max_cm2?: number | null
          print_area_min_cm2?: number | null
          product_category?: string | null
          provider_code?: string | null
          repack_unit_cost?: number | null
          requires_manual_validation?: boolean | null
          requires_negative_positive?: boolean | null
          requires_plate?: boolean | null
          requires_repack?: boolean | null
          requires_setup?: boolean | null
          setup_cost?: number | null
          setup_cost_scope?: string | null
          shape_type?: string | null
          source_row?: string | null
          source_section?: string | null
          unit_cost?: number | null
          validation_notes?: string | null
        }
        Update: {
          additional_color_fixed_cost?: number | null
          additional_color_unit_cost?: number | null
          batch_id?: string
          colors_max?: number | null
          colors_min?: number | null
          compatibility_status?: string | null
          cost_model?: string | null
          created_at?: string
          extra_fixed_cost?: number | null
          extra_unit_cost?: number | null
          first_color_fixed_cost?: number | null
          first_color_unit_cost?: number | null
          fixed_cost?: number | null
          id?: string
          material?: string | null
          max_qty?: number | null
          method_code?: string | null
          method_name?: string | null
          min_qty?: number | null
          minimum_billable_qty?: number | null
          minimum_charge?: number | null
          mold_cost?: number | null
          negative_positive_cost?: number | null
          negative_positive_cost_scope?: string | null
          normalization_status?: string
          notes_internal?: string | null
          plate_cost?: number | null
          plate_cost_scope?: string | null
          positions_max?: number | null
          positions_min?: number | null
          print_area_max_cm2?: number | null
          print_area_min_cm2?: number | null
          product_category?: string | null
          provider_code?: string | null
          repack_unit_cost?: number | null
          requires_manual_validation?: boolean | null
          requires_negative_positive?: boolean | null
          requires_plate?: boolean | null
          requires_repack?: boolean | null
          requires_setup?: boolean | null
          setup_cost?: number | null
          setup_cost_scope?: string | null
          shape_type?: string | null
          source_row?: string | null
          source_section?: string | null
          unit_cost?: number | null
          validation_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "print_import_raw_rules_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "print_import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      print_methods: {
        Row: {
          active: boolean
          code: string
          created_at: string
          description: string | null
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      print_operational_rules: {
        Row: {
          change_ink_same_logo_cost: number | null
          created_at: string
          id: string
          manual_review_threshold: NonNullable<Json>
          normal_lead_time_days: number | null
          notes: string | null
          price_book_id: string | null
          rush_lead_time_days: number | null
          rush_multiplier: number | null
          sample_cost: number | null
          sample_required: boolean
          technique_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          change_ink_same_logo_cost?: number | null
          created_at?: string
          id?: string
          manual_review_threshold?: NonNullable<Json>
          normal_lead_time_days?: number | null
          notes?: string | null
          price_book_id?: string | null
          rush_lead_time_days?: number | null
          rush_multiplier?: number | null
          sample_cost?: number | null
          sample_required?: boolean
          technique_id?: string | null
          updated_at?: string
        }
        Update: {
          change_ink_same_logo_cost?: number | null
          created_at?: string
          id?: string
          manual_review_threshold?: NonNullable<Json>
          normal_lead_time_days?: number | null
          notes?: string | null
          price_book_id?: string | null
          rush_lead_time_days?: number | null
          rush_multiplier?: number | null
          sample_cost?: number | null
          sample_required?: boolean
          technique_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_operational_rules_price_book_id_fkey"
            columns: ["price_book_id"]
            isOneToOne: false
            referencedRelation: "print_price_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_operational_rules_technique_id_fkey"
            columns: ["technique_id"]
            isOneToOne: false
            referencedRelation: "print_techniques"
            referencedColumns: ["id"]
          },
        ]
      }
      print_price_books: {
        Row: {
          active_from: string
          active_until: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          supplier_name: string | null
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          active_from?: string
          active_until?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          supplier_name?: string | null
          updated_at?: string
          version: string
        }
        Update: {
          active_from?: string
          active_until?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          supplier_name?: string | null
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      print_pricing_rules: {
        Row: {
          active: boolean
          additional_color_fixed_cost: number
          additional_color_unit_cost: number | null
          colors_max: number | null
          colors_min: number
          cost_model: string
          created_at: string
          currency: string
          extra_fixed_cost: number
          extra_unit_cost: number
          first_color_fixed_cost: number
          first_color_unit_cost: number | null
          fixed_cost: number
          id: string
          includes_negative_positive: boolean
          includes_plate: boolean
          includes_setup: boolean
          material: string | null
          max_qty: number | null
          min_qty: number
          minimum_billable_qty: number | null
          minimum_charge: number
          mold_cost: number
          negative_positive_cost: number
          negative_positive_cost_scope: string
          notes_internal: string | null
          plate_cost: number
          plate_cost_scope: string
          positions_max: number | null
          positions_min: number
          print_method_id: string
          product_category: string | null
          provider_id: string
          repack_unit_cost: number
          rule_name: string | null
          setup_cost: number
          setup_cost_scope: string
          source_name: string | null
          unit_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          additional_color_fixed_cost?: number
          additional_color_unit_cost?: number | null
          colors_max?: number | null
          colors_min?: number
          cost_model?: string
          created_at?: string
          currency?: string
          extra_fixed_cost?: number
          extra_unit_cost?: number
          first_color_fixed_cost?: number
          first_color_unit_cost?: number | null
          fixed_cost?: number
          id?: string
          includes_negative_positive?: boolean
          includes_plate?: boolean
          includes_setup?: boolean
          material?: string | null
          max_qty?: number | null
          min_qty?: number
          minimum_billable_qty?: number | null
          minimum_charge?: number
          mold_cost?: number
          negative_positive_cost?: number
          negative_positive_cost_scope?: string
          notes_internal?: string | null
          plate_cost?: number
          plate_cost_scope?: string
          positions_max?: number | null
          positions_min?: number
          print_method_id: string
          product_category?: string | null
          provider_id: string
          repack_unit_cost?: number
          rule_name?: string | null
          setup_cost?: number
          setup_cost_scope?: string
          source_name?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          additional_color_fixed_cost?: number
          additional_color_unit_cost?: number | null
          colors_max?: number | null
          colors_min?: number
          cost_model?: string
          created_at?: string
          currency?: string
          extra_fixed_cost?: number
          extra_unit_cost?: number
          first_color_fixed_cost?: number
          first_color_unit_cost?: number | null
          fixed_cost?: number
          id?: string
          includes_negative_positive?: boolean
          includes_plate?: boolean
          includes_setup?: boolean
          material?: string | null
          max_qty?: number | null
          min_qty?: number
          minimum_billable_qty?: number | null
          minimum_charge?: number
          mold_cost?: number
          negative_positive_cost?: number
          negative_positive_cost_scope?: string
          notes_internal?: string | null
          plate_cost?: number
          plate_cost_scope?: string
          positions_max?: number | null
          positions_min?: number
          print_method_id?: string
          product_category?: string | null
          provider_id?: string
          repack_unit_cost?: number
          rule_name?: string | null
          setup_cost?: number
          setup_cost_scope?: string
          source_name?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_pricing_rules_print_method_id_fkey"
            columns: ["print_method_id"]
            isOneToOne: false
            referencedRelation: "print_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_pricing_rules_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "print_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      print_product_compatibility_rules: {
        Row: {
          active: boolean
          colors_max: number | null
          compatibility_status: string
          created_at: string
          extra_fixed_cost: number
          extra_unit_cost: number
          id: string
          material: string | null
          notes_internal: string | null
          positions_max: number | null
          print_area_max_cm2: number | null
          print_area_min_cm2: number | null
          print_method_id: string
          product_category: string | null
          requires_manual_validation: boolean
          requires_negative_positive: boolean
          requires_plate: boolean
          requires_repack: boolean
          requires_setup: boolean
          shape_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          colors_max?: number | null
          compatibility_status?: string
          created_at?: string
          extra_fixed_cost?: number
          extra_unit_cost?: number
          id?: string
          material?: string | null
          notes_internal?: string | null
          positions_max?: number | null
          print_area_max_cm2?: number | null
          print_area_min_cm2?: number | null
          print_method_id: string
          product_category?: string | null
          requires_manual_validation?: boolean
          requires_negative_positive?: boolean
          requires_plate?: boolean
          requires_repack?: boolean
          requires_setup?: boolean
          shape_type?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          colors_max?: number | null
          compatibility_status?: string
          created_at?: string
          extra_fixed_cost?: number
          extra_unit_cost?: number
          id?: string
          material?: string | null
          notes_internal?: string | null
          positions_max?: number | null
          print_area_max_cm2?: number | null
          print_area_min_cm2?: number | null
          print_method_id?: string
          product_category?: string | null
          requires_manual_validation?: boolean
          requires_negative_positive?: boolean
          requires_plate?: boolean
          requires_repack?: boolean
          requires_setup?: boolean
          shape_type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_product_compatibility_rules_print_method_id_fkey"
            columns: ["print_method_id"]
            isOneToOne: false
            referencedRelation: "print_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      print_providers: {
        Row: {
          active: boolean
          code: string
          created_at: string
          description: string | null
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      print_required_inputs: {
        Row: {
          created_at: string
          id: string
          input_key: string
          input_type: string
          is_required: boolean
          label: string
          technique_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          input_key: string
          input_type: string
          is_required?: boolean
          label: string
          technique_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          input_key?: string
          input_type?: string
          is_required?: boolean
          label?: string
          technique_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "print_required_inputs_technique_id_fkey"
            columns: ["technique_id"]
            isOneToOne: false
            referencedRelation: "print_techniques"
            referencedColumns: ["id"]
          },
        ]
      }
      print_settings: {
        Row: {
          created_at: string
          default_logistics_fee_mxn: number
          default_logistics_job_count: number
          default_margin_pct: number
          default_sample_fee_mxn: number
          default_urgency_pct: number
          id: string
          minimum_profit_mxn: number
          notes: string | null
          operational_buffer_pct: number
          singleton: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_logistics_fee_mxn?: number
          default_logistics_job_count?: number
          default_margin_pct?: number
          default_sample_fee_mxn?: number
          default_urgency_pct?: number
          id?: string
          minimum_profit_mxn?: number
          notes?: string | null
          operational_buffer_pct?: number
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          default_logistics_fee_mxn?: number
          default_logistics_job_count?: number
          default_margin_pct?: number
          default_sample_fee_mxn?: number
          default_urgency_pct?: number
          id?: string
          minimum_profit_mxn?: number
          notes?: string | null
          operational_buffer_pct?: number
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      print_setup_charges: {
        Row: {
          amount: number
          applies_by_default: boolean
          category_id: string | null
          charge_unit: string
          code: string
          created_at: string
          id: string
          name: string
          notes: string | null
          requires_manual_review: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          applies_by_default?: boolean
          category_id?: string | null
          charge_unit: string
          code: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          requires_manual_review?: boolean
          updated_at?: string
        }
        Update: {
          amount?: number
          applies_by_default?: boolean
          category_id?: string | null
          charge_unit?: string
          code?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          requires_manual_review?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_setup_charges_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "print_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      print_tariff_ranges: {
        Row: {
          additional_ink_mode: string
          additional_ink_price: number | null
          calculation_model: string
          category_id: string | null
          created_at: string
          first_ink_price: number | null
          id: string
          max_qty: number | null
          min_qty: number
          min_service_price: number | null
          notes: string | null
          requires_manual_review: boolean
          unit_price: number | null
          updated_at: string
          urgency_multiplier: number | null
        }
        ComputedFields: never
        Insert: {
          additional_ink_mode?: string
          additional_ink_price?: number | null
          calculation_model?: string
          category_id?: string | null
          created_at?: string
          first_ink_price?: number | null
          id?: string
          max_qty?: number | null
          min_qty: number
          min_service_price?: number | null
          notes?: string | null
          requires_manual_review?: boolean
          unit_price?: number | null
          updated_at?: string
          urgency_multiplier?: number | null
        }
        Update: {
          additional_ink_mode?: string
          additional_ink_price?: number | null
          calculation_model?: string
          category_id?: string | null
          created_at?: string
          first_ink_price?: number | null
          id?: string
          max_qty?: number | null
          min_qty?: number
          min_service_price?: number | null
          notes?: string | null
          requires_manual_review?: boolean
          unit_price?: number | null
          updated_at?: string
          urgency_multiplier?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "print_tariff_ranges_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "print_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      print_techniques: {
        Row: {
          code: string
          created_at: string
          id: string
          name: string
          notes: string | null
          price_book_id: string | null
          pricing_mode: string
          requires_manual_review: boolean
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          price_book_id?: string | null
          pricing_mode?: string
          requires_manual_review?: boolean
          status?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          price_book_id?: string | null
          pricing_mode?: string
          requires_manual_review?: boolean
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_techniques_price_book_id_fkey"
            columns: ["price_book_id"]
            isOneToOne: false
            referencedRelation: "print_price_books"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      product_category_aliases: {
        Row: {
          category_id: string
          confidence: number
          created_at: string
          id: string
          is_active: boolean
          notes: string | null
          provider_code: string
          source_category: string
          source_subcategory: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          confidence?: number
          created_at?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          provider_code?: string
          source_category: string
          source_subcategory?: string
          updated_at?: string
        }
        Update: {
          category_id?: string
          confidence?: number
          created_at?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          provider_code?: string
          source_category?: string
          source_subcategory?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_category_aliases_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      product_category_assignments: {
        Row: {
          category_id: string
          confidence: number
          created_at: string
          id: string
          notes: string | null
          producto_b2b_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          confidence?: number
          created_at?: string
          id?: string
          notes?: string | null
          producto_b2b_id: string
          source?: string
          updated_at?: string
        }
        Update: {
          category_id?: string
          confidence?: number
          created_at?: string
          id?: string
          notes?: string | null
          producto_b2b_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_category_assignments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_category_assignments_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: true
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_category_assignments_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: true
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      product_category_review_queue: {
        Row: {
          created_at: string
          current_category: string | null
          current_subcategory: string | null
          id: string
          producto_b2b_id: string
          reason: string
          reviewer_notes: string | null
          status: string
          suggested_category_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_category?: string | null
          current_subcategory?: string | null
          id?: string
          producto_b2b_id: string
          reason: string
          reviewer_notes?: string | null
          status?: string
          suggested_category_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_category?: string | null
          current_subcategory?: string | null
          id?: string
          producto_b2b_id?: string
          reason?: string
          reviewer_notes?: string | null
          status?: string
          suggested_category_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_category_review_queue_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_category_review_queue_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_category_review_queue_suggested_category_id_fkey"
            columns: ["suggested_category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      product_collection_assignments: {
        Row: {
          collection_id: string
          confidence: number
          created_at: string
          id: string
          notes: string | null
          producto_b2b_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collection_id: string
          confidence?: number
          created_at?: string
          id?: string
          notes?: string | null
          producto_b2b_id: string
          source?: string
          updated_at?: string
        }
        Update: {
          collection_id?: string
          confidence?: number
          created_at?: string
          id?: string
          notes?: string | null
          producto_b2b_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_collection_assignments_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "product_collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_collection_assignments_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_collection_assignments_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      product_collections: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      product_personalization_capabilities: {
        Row: {
          active: boolean
          can_engrave: boolean
          can_full_color: boolean
          can_personalize: boolean
          can_print_1_ink: boolean
          can_print_2_ink: boolean
          can_print_3_plus_ink: boolean
          clave_producto: string | null
          compatibility_rules: NonNullable<Json>
          created_at: string
          economy_recommendation: string
          id: string
          internal_note: string | null
          max_recommended_inks: number
          producto_b2b_id: string
          public_note: string | null
          requires_manual_review: boolean
          restriction_note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          can_engrave?: boolean
          can_full_color?: boolean
          can_personalize?: boolean
          can_print_1_ink?: boolean
          can_print_2_ink?: boolean
          can_print_3_plus_ink?: boolean
          clave_producto?: string | null
          compatibility_rules?: NonNullable<Json>
          created_at?: string
          economy_recommendation?: string
          id?: string
          internal_note?: string | null
          max_recommended_inks?: number
          producto_b2b_id: string
          public_note?: string | null
          requires_manual_review?: boolean
          restriction_note?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          can_engrave?: boolean
          can_full_color?: boolean
          can_personalize?: boolean
          can_print_1_ink?: boolean
          can_print_2_ink?: boolean
          can_print_3_plus_ink?: boolean
          clave_producto?: string | null
          compatibility_rules?: NonNullable<Json>
          created_at?: string
          economy_recommendation?: string
          id?: string
          internal_note?: string | null
          max_recommended_inks?: number
          producto_b2b_id?: string
          public_note?: string | null
          requires_manual_review?: boolean
          restriction_note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_personalization_capabilities_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: true
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_personalization_capabilities_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: true
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      product_print_profiles: {
        Row: {
          active: boolean
          blocked_method_codes: string[]
          created_at: string
          default_positions: number
          id: string
          material_normalized: string | null
          notes_internal: string | null
          print_area_cm2: number | null
          print_area_height_cm: number | null
          print_area_width_cm: number | null
          product_category_normalized: string | null
          product_key: string | null
          product_name: string | null
          producto_b2b_id: string | null
          producto_publico_id: string | null
          recommended_method_codes: string[]
          requires_manual_validation: boolean
          shape_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          blocked_method_codes?: string[]
          created_at?: string
          default_positions?: number
          id?: string
          material_normalized?: string | null
          notes_internal?: string | null
          print_area_cm2?: number | null
          print_area_height_cm?: number | null
          print_area_width_cm?: number | null
          product_category_normalized?: string | null
          product_key?: string | null
          product_name?: string | null
          producto_b2b_id?: string | null
          producto_publico_id?: string | null
          recommended_method_codes?: string[]
          requires_manual_validation?: boolean
          shape_type?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          blocked_method_codes?: string[]
          created_at?: string
          default_positions?: number
          id?: string
          material_normalized?: string | null
          notes_internal?: string | null
          print_area_cm2?: number | null
          print_area_height_cm?: number | null
          print_area_width_cm?: number | null
          product_category_normalized?: string | null
          product_key?: string | null
          product_name?: string | null
          producto_b2b_id?: string | null
          producto_publico_id?: string | null
          recommended_method_codes?: string[]
          requires_manual_validation?: boolean
          shape_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      product_search_aliases: {
        Row: {
          boost: number
          category_slug: string | null
          created_at: string
          expanded_terms: string[]
          id: string
          is_active: boolean
          notes: string | null
          term: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          boost?: number
          category_slug?: string | null
          created_at?: string
          expanded_terms?: string[]
          id?: string
          is_active?: boolean
          notes?: string | null
          term: string
          updated_at?: string
        }
        Update: {
          boost?: number
          category_slug?: string | null
          created_at?: string
          expanded_terms?: string[]
          id?: string
          is_active?: boolean
          notes?: string | null
          term?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_search_aliases_category_slug_fkey"
            columns: ["category_slug"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["slug"]
          },
        ]
      }
      product_subcategories: {
        Row: {
          category_id: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_subcategories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      product_subcategory_aliases: {
        Row: {
          alias: string
          boost: number
          created_at: string
          id: string
          is_active: boolean
          normalized_alias: string
          notes: string | null
          subcategory_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          boost?: number
          created_at?: string
          id?: string
          is_active?: boolean
          normalized_alias: string
          notes?: string | null
          subcategory_id: string
          updated_at?: string
        }
        Update: {
          alias?: string
          boost?: number
          created_at?: string
          id?: string
          is_active?: boolean
          normalized_alias?: string
          notes?: string | null
          subcategory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_subcategory_aliases_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "product_subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      product_subcategory_assignments: {
        Row: {
          confidence: number
          created_at: string
          id: string
          notes: string | null
          producto_b2b_id: string
          source: string
          subcategory_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          id?: string
          notes?: string | null
          producto_b2b_id: string
          source?: string
          subcategory_id: string
          updated_at?: string
        }
        Update: {
          confidence?: number
          created_at?: string
          id?: string
          notes?: string | null
          producto_b2b_id?: string
          source?: string
          subcategory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_subcategory_assignments_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_subcategory_assignments_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_subcategory_assignments_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "product_subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      product_subcategory_review_queue: {
        Row: {
          confidence: number
          created_at: string
          current_category_id: string | null
          decision_notes: string | null
          id: string
          producto_b2b_id: string
          reason: string
          reviewed_at: string | null
          status: string
          suggested_subcategory_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          current_category_id?: string | null
          decision_notes?: string | null
          id?: string
          producto_b2b_id: string
          reason: string
          reviewed_at?: string | null
          status?: string
          suggested_subcategory_id?: string | null
          updated_at?: string
        }
        Update: {
          confidence?: number
          created_at?: string
          current_category_id?: string | null
          decision_notes?: string | null
          id?: string
          producto_b2b_id?: string
          reason?: string
          reviewed_at?: string | null
          status?: string
          suggested_subcategory_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_subcategory_review_queue_current_category_id_fkey"
            columns: ["current_category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_subcategory_review_queue_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_subcategory_review_queue_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_subcategory_review_queue_suggested_subcategory_id_fkey"
            columns: ["suggested_subcategory_id"]
            isOneToOne: false
            referencedRelation: "product_subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_b2b_oferta_map: {
        Row: {
          created_at: string
          id: string
          id_interno: string | null
          is_primary: boolean
          match_reason: string | null
          match_score: number | null
          oferta_id: string
          producto_b2b_id: string | null
          proveedor_id: string | null
          provider_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          id_interno?: string | null
          is_primary?: boolean
          match_reason?: string | null
          match_score?: number | null
          oferta_id: string
          producto_b2b_id?: string | null
          proveedor_id?: string | null
          provider_code?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          id_interno?: string | null
          is_primary?: boolean
          match_reason?: string | null
          match_score?: number | null
          oferta_id?: string
          producto_b2b_id?: string | null
          proveedor_id?: string | null
          provider_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "producto_b2b_oferta_map_oferta_id_fkey"
            columns: ["oferta_id"]
            isOneToOne: true
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_b2b_oferta_map_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_b2b_oferta_map_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_b2b_oferta_map_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_b2b_status: {
        Row: {
          created_at: string
          id: string
          id_interno: string | null
          image_available: boolean
          kit_eligible: boolean
          last_stock_sync_at: string | null
          price_valid: boolean
          producto_b2b_id: string | null
          public_visible: boolean
          quote_mode: string
          stock_qty: number | null
          stock_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          id_interno?: string | null
          image_available?: boolean
          kit_eligible?: boolean
          last_stock_sync_at?: string | null
          price_valid?: boolean
          producto_b2b_id?: string | null
          public_visible?: boolean
          quote_mode?: string
          stock_qty?: number | null
          stock_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          id_interno?: string | null
          image_available?: boolean
          kit_eligible?: boolean
          last_stock_sync_at?: string | null
          price_valid?: boolean
          producto_b2b_id?: string | null
          public_visible?: boolean
          quote_mode?: string
          stock_qty?: number | null
          stock_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "producto_b2b_status_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_b2b_status_producto_b2b_id_fkey"
            columns: ["producto_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_precio_escalas: {
        Row: {
          created_at: string
          currency: string
          id: string
          max_qty: number | null
          min_qty: number
          oferta_id: string
          proveedor_id: string
          source_field: string | null
          unit_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          max_qty?: number | null
          min_qty?: number
          oferta_id: string
          proveedor_id: string
          source_field?: string | null
          unit_cost: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          max_qty?: number | null
          min_qty?: number
          oferta_id?: string
          proveedor_id?: string
          source_field?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "producto_precio_escalas_oferta_id_fkey"
            columns: ["oferta_id"]
            isOneToOne: false
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_precio_escalas_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_proveedor_ofertas: {
        Row: {
          activo: boolean
          atributos: NonNullable<Json>
          color_code: string
          color_nombre: string | null
          created_at: string
          id: string
          imagen_url: string | null
          material: string | null
          modelo: string | null
          proveedor_id: string
          provider_raw_product_id: string
          talla: string
          updated_at: string
          variant_sku: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          atributos?: NonNullable<Json>
          color_code?: string
          color_nombre?: string | null
          created_at?: string
          id?: string
          imagen_url?: string | null
          material?: string | null
          modelo?: string | null
          proveedor_id: string
          provider_raw_product_id: string
          talla?: string
          updated_at?: string
          variant_sku?: string
        }
        Update: {
          activo?: boolean
          atributos?: NonNullable<Json>
          color_code?: string
          color_nombre?: string | null
          created_at?: string
          id?: string
          imagen_url?: string | null
          material?: string | null
          modelo?: string | null
          proveedor_id?: string
          provider_raw_product_id?: string
          talla?: string
          updated_at?: string
          variant_sku?: string
        }
        Relationships: [
          {
            foreignKeyName: "producto_proveedor_ofertas_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_proveedor_ofertas_provider_raw_product_id_fkey"
            columns: ["provider_raw_product_id"]
            isOneToOne: false
            referencedRelation: "provider_raw_products"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_proveedor_stock: {
        Row: {
          cantidad: number
          disponibilidad: string
          id: string
          oferta_id: string
          proveedor_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantidad?: number
          disponibilidad?: string
          id?: string
          oferta_id: string
          proveedor_id: string
          updated_at?: string
        }
        Update: {
          cantidad?: number
          disponibilidad?: string
          id?: string
          oferta_id?: string
          proveedor_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "producto_proveedor_stock_oferta_id_fkey"
            columns: ["oferta_id"]
            isOneToOne: true
            referencedRelation: "producto_proveedor_ofertas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_proveedor_stock_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      productos_b2b: {
        Row: {
          activo: boolean | null
          categoria_principal: string | null
          costeo: Json | null
          created_at: string | null
          datos_generales: Json | null
          datos_logistica_b2b: Json | null
          especificaciones_tecnicas: Json | null
          id: string
          id_interno: string
          imagenes: Json | null
          motor_de_personalizacion: Json | null
          proveedor_nombre: string
          sku_base: string | null
          updated_at: string | null
          variantes: Json | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean | null
          categoria_principal?: string | null
          costeo?: Json | null
          created_at?: string | null
          datos_generales?: Json | null
          datos_logistica_b2b?: Json | null
          especificaciones_tecnicas?: Json | null
          id?: string
          id_interno: string
          imagenes?: Json | null
          motor_de_personalizacion?: Json | null
          proveedor_nombre: string
          sku_base?: string | null
          updated_at?: string | null
          variantes?: Json | null
        }
        Update: {
          activo?: boolean | null
          categoria_principal?: string | null
          costeo?: Json | null
          created_at?: string | null
          datos_generales?: Json | null
          datos_logistica_b2b?: Json | null
          especificaciones_tecnicas?: Json | null
          id?: string
          id_interno?: string
          imagenes?: Json | null
          motor_de_personalizacion?: Json | null
          proveedor_nombre?: string
          sku_base?: string | null
          updated_at?: string | null
          variantes?: Json | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          cargo: string | null
          created_at: string
          email_comercial: string | null
          firma: string | null
          full_name: string | null
          id: string
          is_active: boolean
          phone: string | null
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          cargo?: string | null
          created_at?: string
          email_comercial?: string | null
          firma?: string | null
          full_name?: string | null
          id: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          avatar_url?: string | null
          cargo?: string | null
          created_at?: string
          email_comercial?: string | null
          firma?: string | null
          full_name?: string | null
          id?: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      proposal_email_events: {
        Row: {
          cotizacion_lead_id: string | null
          created_at: string
          email_type: string
          error_message: string | null
          id: string
          provider_message_id: string | null
          recipient_email: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          cotizacion_lead_id?: string | null
          created_at?: string
          email_type: string
          error_message?: string | null
          id?: string
          provider_message_id?: string | null
          recipient_email: string
          sent_at?: string | null
          status: string
        }
        Update: {
          cotizacion_lead_id?: string | null
          created_at?: string
          email_type?: string
          error_message?: string | null
          id?: string
          provider_message_id?: string | null
          recipient_email?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_email_events_cotizacion_lead_id_fkey"
            columns: ["cotizacion_lead_id"]
            isOneToOne: false
            referencedRelation: "cotizaciones_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      proveedores: {
        Row: {
          activo: boolean
          code: string
          config: NonNullable<Json>
          created_at: string
          id: string
          last_sync_at: string | null
          markup_pct: number
          moneda: string
          nombre: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          code: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          last_sync_at?: string | null
          markup_pct?: number
          moneda?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          code?: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          last_sync_at?: string | null
          markup_pct?: number
          moneda?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: []
      }
      provider_import_batches: {
        Row: {
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          items_failed: number
          items_received: number
          items_upserted: number
          mode: string
          proveedor_id: string
          started_at: string
          status: string
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          items_failed?: number
          items_received?: number
          items_upserted?: number
          mode?: string
          proveedor_id: string
          started_at?: string
          status?: string
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          items_failed?: number
          items_received?: number
          items_upserted?: number
          mode?: string
          proveedor_id?: string
          started_at?: string
          status?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_import_batches_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_pricing_rules: {
        Row: {
          base_cost_strategy: string
          cost_factor: number
          created_at: string
          fallback_strategy: string
          id: string
          notes: string | null
          provider_code: string
          provider_tier_number: number | null
          requires_manual_review_on_fallback: boolean
          rule_set_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_cost_strategy: string
          cost_factor?: number
          created_at?: string
          fallback_strategy?: string
          id?: string
          notes?: string | null
          provider_code: string
          provider_tier_number?: number | null
          requires_manual_review_on_fallback?: boolean
          rule_set_id: string
          updated_at?: string
        }
        Update: {
          base_cost_strategy?: string
          cost_factor?: number
          created_at?: string
          fallback_strategy?: string
          id?: string
          notes?: string | null
          provider_code?: string
          provider_tier_number?: number | null
          requires_manual_review_on_fallback?: boolean
          rule_set_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_pricing_rules_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_raw_products: {
        Row: {
          activo: boolean
          batch_id: string | null
          categoria: string | null
          created_at: string
          descripcion: string | null
          id: string
          last_seen_at: string
          nombre: string | null
          productos_b2b_id: string | null
          proveedor_id: string
          provider_sku: string
          raw_payload: NonNullable<Json>
          subcategoria: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          batch_id?: string | null
          categoria?: string | null
          created_at?: string
          descripcion?: string | null
          id?: string
          last_seen_at?: string
          nombre?: string | null
          productos_b2b_id?: string | null
          proveedor_id: string
          provider_sku: string
          raw_payload: NonNullable<Json>
          subcategoria?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          batch_id?: string | null
          categoria?: string | null
          created_at?: string
          descripcion?: string | null
          id?: string
          last_seen_at?: string
          nombre?: string | null
          productos_b2b_id?: string | null
          proveedor_id?: string
          provider_sku?: string
          raw_payload?: NonNullable<Json>
          subcategoria?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_raw_products_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "provider_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_raw_products_productos_b2b_id_fkey"
            columns: ["productos_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_raw_products_productos_b2b_id_fkey"
            columns: ["productos_b2b_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_raw_products_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_levels: {
        Row: {
          created_at: string
          id: string
          level_number: number
          rule_set_id: string
          threshold_amount_mxn: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          level_number: number
          rule_set_id: string
          threshold_amount_mxn: number
        }
        Update: {
          created_at?: string
          id?: string
          level_number?: number
          rule_set_id?: string
          threshold_amount_mxn?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_levels_rule_set_id_fkey"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_approval_requests: {
        Row: {
          created_at: string
          id: string
          reason: string | null
          request_type: string
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          snapshot_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason?: string | null
          request_type: string
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          snapshot_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string | null
          request_type?: string
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          snapshot_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_approval_requests_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "quote_calculation_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_calculation_snapshots: {
        Row: {
          balance_amount: number | null
          created_at: string
          created_by: string | null
          deposit_amount: number | null
          deposit_percent: number | null
          discounts_total: number | null
          id: string
          internal_margin_percent: number | null
          internal_profit: number | null
          lead_id: string | null
          pricing_rule_set_id: string | null
          print_price_book_id: string | null
          print_subtotal_before_tax: number | null
          product_subtotal_before_tax: number | null
          quote_id: string | null
          snapshot: NonNullable<Json>
          subtotal_before_tax: number | null
          tax_amount: number | null
          tax_rate: number
          total_with_tax: number | null
        }
        ComputedFields: never
        Insert: {
          balance_amount?: number | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number | null
          deposit_percent?: number | null
          discounts_total?: number | null
          id?: string
          internal_margin_percent?: number | null
          internal_profit?: number | null
          lead_id?: string | null
          pricing_rule_set_id?: string | null
          print_price_book_id?: string | null
          print_subtotal_before_tax?: number | null
          product_subtotal_before_tax?: number | null
          quote_id?: string | null
          snapshot: NonNullable<Json>
          subtotal_before_tax?: number | null
          tax_amount?: number | null
          tax_rate?: number
          total_with_tax?: number | null
        }
        Update: {
          balance_amount?: number | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number | null
          deposit_percent?: number | null
          discounts_total?: number | null
          id?: string
          internal_margin_percent?: number | null
          internal_profit?: number | null
          lead_id?: string | null
          pricing_rule_set_id?: string | null
          print_price_book_id?: string | null
          print_subtotal_before_tax?: number | null
          product_subtotal_before_tax?: number | null
          quote_id?: string | null
          snapshot?: NonNullable<Json>
          subtotal_before_tax?: number | null
          tax_amount?: number | null
          tax_rate?: number
          total_with_tax?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_calculation_snapshots_pricing_rule_set_id_fkey"
            columns: ["pricing_rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_calculation_snapshots_print_price_book_id_fkey"
            columns: ["print_price_book_id"]
            isOneToOne: false
            referencedRelation: "print_price_books"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_discounts: {
        Row: {
          amount: number | null
          applies_to: string
          approved_by: string | null
          created_at: string
          created_by: string | null
          discount_rule_id: string | null
          discount_type: string
          id: string
          percent: number | null
          reason: string
          snapshot_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          applies_to: string
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          discount_rule_id?: string | null
          discount_type: string
          id?: string
          percent?: number | null
          reason: string
          snapshot_id: string
        }
        Update: {
          amount?: number | null
          applies_to?: string
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          discount_rule_id?: string | null
          discount_type?: string
          id?: string
          percent?: number | null
          reason?: string
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_discounts_discount_rule_id_fkey"
            columns: ["discount_rule_id"]
            isOneToOne: false
            referencedRelation: "discount_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_discounts_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "quote_calculation_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_payment_terms: {
        Row: {
          approved_by: string | null
          balance_amount: number | null
          created_at: string
          created_by: string | null
          deposit_amount: number | null
          deposit_percent: number | null
          id: string
          manual_override: boolean
          override_reason: string | null
          payment_due_stage: string | null
          payment_term_rule_id: string | null
          snapshot_id: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          balance_amount?: number | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number | null
          deposit_percent?: number | null
          id?: string
          manual_override?: boolean
          override_reason?: string | null
          payment_due_stage?: string | null
          payment_term_rule_id?: string | null
          snapshot_id: string
        }
        Update: {
          approved_by?: string | null
          balance_amount?: number | null
          created_at?: string
          created_by?: string | null
          deposit_amount?: number | null
          deposit_percent?: number | null
          id?: string
          manual_override?: boolean
          override_reason?: string | null
          payment_due_stage?: string | null
          payment_term_rule_id?: string | null
          snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_payment_terms_payment_term_rule_id_fkey"
            columns: ["payment_term_rule_id"]
            isOneToOne: false
            referencedRelation: "payment_term_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_payment_terms_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "quote_calculation_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_members: {
        Row: {
          active: boolean
          created_at: string
          display_name: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_name?: string | null
          role: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string | null
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      stock_refresh_cursors: {
        Row: {
          cycle_count: number
          last_completed_cycle_at: string | null
          last_run_at: string | null
          next_offer_offset: number | null
          next_offset: number
          next_page: number
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cycle_count?: number
          last_completed_cycle_at?: string | null
          last_run_at?: string | null
          next_offer_offset?: number | null
          next_offset?: number
          next_page?: number
          provider: string
          updated_at?: string
        }
        Update: {
          cycle_count?: number
          last_completed_cycle_at?: string | null
          last_run_at?: string | null
          next_offer_offset?: number | null
          next_offset?: number
          next_page?: number
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_refresh_locks: {
        Row: {
          acquired_at: string
          lock_token: string
          locked_until: string
          run_id: string | null
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          lock_token: string
          locked_until: string
          run_id?: string | null
          scope: string
          updated_at?: string
        }
        Update: {
          acquired_at?: string
          lock_token?: string
          locked_until?: string
          run_id?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_refresh_run_items: {
        Row: {
          batch_number: number
          created_at: string
          error: string | null
          id: string
          items_seen: number
          offer_offset_used: number | null
          offset_used: number | null
          page_used: number | null
          provider: string
          response: NonNullable<Json>
          run_id: string
          status: string
          stock_updated: number
        }
        ComputedFields: never
        Insert: {
          batch_number: number
          created_at?: string
          error?: string | null
          id?: string
          items_seen?: number
          offer_offset_used?: number | null
          offset_used?: number | null
          page_used?: number | null
          provider: string
          response?: NonNullable<Json>
          run_id: string
          status: string
          stock_updated?: number
        }
        Update: {
          batch_number?: number
          created_at?: string
          error?: string | null
          id?: string
          items_seen?: number
          offer_offset_used?: number | null
          offset_used?: number | null
          page_used?: number | null
          provider?: string
          response?: NonNullable<Json>
          run_id?: string
          status?: string
          stock_updated?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_refresh_run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "stock_refresh_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_refresh_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          id: string
          mode: string
          params: NonNullable<Json>
          provider: string
          result: NonNullable<Json>
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          finished_at?: string | null
          id?: string
          mode: string
          params?: NonNullable<Json>
          provider: string
          result?: NonNullable<Json>
          started_at?: string
          status: string
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          id?: string
          mode?: string
          params?: NonNullable<Json>
          provider?: string
          result?: NonNullable<Json>
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      tabuladores_impresion: {
        Row: {
          activo: boolean | null
          costo_setup_fijo: number | null
          id: string
          tarifas_por_volumen: Json | null
          tecnica_nombre: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean | null
          costo_setup_fijo?: number | null
          id?: string
          tarifas_por_volumen?: Json | null
          tecnica_nombre: string
          updated_at?: string | null
        }
        Update: {
          activo?: boolean | null
          costo_setup_fijo?: number | null
          id?: string
          tarifas_por_volumen?: Json | null
          tecnica_nombre?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      catalog_price_v2_current_prices: {
        Row: {
          computed_at: string | null
          currency: string | null
          generation_id: string | null
          minimum_quantity: number | null
          price_before_tax_mxn: number | null
          product_id: string | null
          public_price_status: string | null
          rule_set_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_generation_fk"
            columns: ["generation_id"]
            isOneToOne: false
            referencedRelation: "catalog_price_cache_v2_generations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_product_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_b2b"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_product_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "productos_publicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_cache_v2_shadow_rule_set_fk"
            columns: ["rule_set_id"]
            isOneToOne: false
            referencedRelation: "pricing_rule_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      productos_publicos: {
        Row: {
          activo: boolean | null
          categoria_principal: string | null
          datos_generales: Json | null
          id: string | null
          id_interno: string | null
          imagenes: Json | null
          motor_de_personalizacion: Json | null
          precio_desde_mxn: number | null
          sku_base: string | null
          updated_at: string | null
          variantes: Json | null
        }
        ComputedFields: never
        Relationships: []
      }
      productos_publicos_legacy_v1: {
        Row: {
          activo: boolean | null
          categoria_principal: string | null
          datos_generales: Json | null
          id: string | null
          id_interno: string | null
          imagenes: Json | null
          motor_de_personalizacion: Json | null
          precio_desde_mxn: number | null
          sku_base: string | null
          updated_at: string | null
          variantes: Json | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      acquire_stock_refresh_lock: {
        Args: {
          p_lock_token: string
          p_run_id: string
          p_scope: string
          p_ttl_seconds?: number
        }
        Returns: boolean
      }
      admin_preview_product_price_v2: {
        Args: {
          p_producto_b2b_id: string
          p_quantity: number
          p_rule_set_id?: string
        }
        Returns: {
          adjusted_unit_cost: number
          applied_cost_factor: number
          applied_level: number
          applied_multiplier: number
          applied_provider_code: string
          applied_unit_cost: number
          currency: string
          is_valid_quantity: boolean
          lower_valid_quantity: number
          minimum_quantity: number
          requested_quantity: number
          rule_set_id: string
          rule_set_version: string
          source_oferta_id: string
          status: string
          subtotal_mxn: number
          suggested: Json
          tax_included: boolean
          unit_price_mxn: number
          upper_valid_quantity: number
          warning_code: string
        }[]
      }
      calculate_forpromotional_continuous_price_v1: {
        Args: {
          p_producto_b2b_id: string
          p_quantity: number
          p_rule_set_id: string
        }
        Returns: {
          currency: string
          is_valid_quantity: boolean
          minimum_quantity: number
          policy_version: string
          requested_quantity: number
          status: string
          subtotal_mxn: number
          unit_price_mxn: number
          warning_code: string
        }[]
      }
      calculate_product_price_v2: {
        Args: {
          p_producto_b2b_id: string
          p_quantity: number
          p_rule_set_id: string
        }
        Returns: {
          adjusted_unit_cost: number
          applied_cost_factor: number
          applied_level: number
          applied_multiplier: number
          applied_provider_code: string
          applied_unit_cost: number
          currency: string
          is_valid_quantity: boolean
          lower_valid_quantity: number
          minimum_quantity: number
          requested_quantity: number
          source_oferta_id: string
          status: string
          subtotal_mxn: number
          suggested: Json
          tax_included: boolean
          unit_price_mxn: number
          upper_valid_quantity: number
          warning_code: string
        }[]
      }
      can_access_campaign: { Args: { _campaign_id: string }; Returns: boolean }
      can_access_chat_session: {
        Args: { _session_id: string }
        Returns: boolean
      }
      can_access_client: { Args: { _client_id: string }; Returns: boolean }
      can_access_deal: { Args: { _deal_id: string }; Returns: boolean }
      can_access_lead: { Args: { _lead_id: string }; Returns: boolean }
      can_manage_formal_quote: { Args: { _quote_id: string }; Returns: boolean }
      capture_assistant_lead_internal: {
        Args: {
          p_budget_range: string
          p_captured: Json
          p_messages: Json
          p_next_follow_up_at: string
          p_privacy_consent: boolean
          p_request_fingerprint: string
          p_request_id: string
          p_summary: string
        }
        Returns: {
          result: string
        }[]
      }
      catalog_governance_admin_dashboard_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      catalog_governance_admin_detail_v1: {
        Args: { p_producto_b2b_id: string }
        Returns: Json
      }
      catalog_governance_admin_queue_v1: {
        Args: {
          p_asset_role?: string
          p_governance_status?: string
          p_issue_code?: string
          p_limit?: number
          p_offset?: number
          p_pricing_status?: string
          p_provider?: string
          p_provider_sku?: string
          p_readiness?: string
          p_rights_status?: string
          p_search?: string
          p_sort?: string
          p_sort_dir?: string
          p_source_type?: string
          p_stock_eligibility?: boolean
          p_visual_status?: string
        }
        Returns: Json
      }
      catalog_governance_readiness_v1: {
        Args: { p_producto_b2b_id?: string }
        Returns: {
          blocking_issue_count: number
          completeness_score: number
          content_pass: boolean
          data_completeness_pass: boolean
          editorial_readiness: string
          evaluated_at: string
          identity_pass: boolean
          image_pass: boolean
          pricing_pass: boolean
          producto_b2b_id: string
          stock_public_eligibility_pass: boolean
        }[]
      }
      catalog_search_model_projection_v1: {
        Args: {
          p_availability?: string
          p_category_slug?: string
          p_collection_slug?: string
          p_color?: string
          p_limit?: number
          p_material?: string
          p_max_moq?: number
          p_max_price?: number
          p_min_moq?: number
          p_min_price?: number
          p_offset?: number
          p_query?: string
        }
        Returns: {
          availability: string
          canonical_model_name: string
          card_moq: number
          card_price: Json
          category: Json
          default_producto_b2b_id: string
          eligible_variant_count: number
          model_id: string
          model_key: string
          projection_version: string
          relevance: number
          representative_image: Json
          result_grain: string
          result_id: string
          search_match: Json
          selected_variant_sku: string
          selected_variant_value: string
          total_count: number
          variants: Json
        }[]
      }
      catalog_search_model_projection_v1_base_20261017: {
        Args: {
          p_availability?: string
          p_category_slug?: string
          p_collection_slug?: string
          p_color?: string
          p_limit?: number
          p_material?: string
          p_max_moq?: number
          p_max_price?: number
          p_min_moq?: number
          p_min_price?: number
          p_offset?: number
          p_query?: string
        }
        Returns: {
          availability: string
          canonical_model_name: string
          card_moq: number
          card_price: Json
          category: Json
          default_producto_b2b_id: string
          eligible_variant_count: number
          model_id: string
          model_key: string
          projection_version: string
          relevance: number
          representative_image: Json
          result_grain: string
          result_id: string
          search_match: Json
          selected_variant_sku: string
          selected_variant_value: string
          total_count: number
          variants: Json
        }[]
      }
      catalog_search_products: {
        Args: {
          p_category_slug?: string
          p_collection_slug?: string
          p_limit?: number
          p_max_price?: number
          p_min_price?: number
          p_offset?: number
          p_query?: string
          p_subcategory_slug?: string
        }
        Returns: {
          categoria_nombre: string
          categoria_slug: string
          descripcion: string
          id: string
          id_interno: string
          imagenes: Json
          nombre: string
          precio_desde_mxn: number
          relevance: number
          sku_base: string
          subcategoria_nombre: string
          subcategoria_slug: string
          total_count: number
        }[]
      }
      catalog_search_products_v2: {
        Args: {
          p_category_slug?: string
          p_collection_slug?: string
          p_limit?: number
          p_max_price?: number
          p_min_price?: number
          p_offset?: number
          p_query?: string
          p_subcategory_slug?: string
        }
        Returns: {
          categoria_nombre: string
          categoria_slug: string
          currency: string
          descripcion: string
          id: string
          id_interno: string
          imagenes: Json
          minimum_quantity: number
          nombre: string
          precio_desde_mxn: number
          pricing_generation_id: string
          public_price_status: string
          relevance: number
          sku_base: string
          subcategoria_nombre: string
          subcategoria_slug: string
          total_count: number
        }[]
      }
      crm_make_lead_dedupe_hash: {
        Args: {
          p_company: string
          p_email: string
          p_phone: string
          p_whatsapp: string
        }
        Returns: string
      }
      crm_product_lookup_safe: {
        Args: { _limit?: number; _query: string }
        Returns: {
          categoria_principal: string
          datos_generales: Json
          id: string
          id_interno: string
          imagenes: Json
          precio_desde_mxn: number
          sku_base: string
          source: string
          variantes: Json
        }[]
      }
      forpromotional_curve_price_v1: {
        Args: { p_cost: number; p_qmin: number; p_quantity: number }
        Returns: number
      }
      create_formal_quote_from_lead_v1: {
        Args: {
          p_expected_snapshot: Json
          p_items: Json
          p_lead_id: string
        }
        Returns: Json
      }
      g4_activate_candidate_v1: {
        Args: { p_candidate_id: string }
        Returns: string
      }
      g4_approve_candidate_v1: {
        Args: { p_candidate_id: string }
        Returns: string
      }
      g4_calculate_product_price_v2_shadow_v1: {
        Args: {
          p_producto_b2b_id: string
          p_quantity: number
          p_rule_set_id: string
        }
        Returns: {
          acquisition_scale_min_qty: number
          acquisition_unit_cost: number
          adjusted_unit_cost: number
          applied_cost_factor: number
          applied_level: number
          applied_multiplier: number
          applied_provider_code: string
          applied_unit_cost: number
          currency: string
          is_valid_quantity: boolean
          lower_valid_quantity: number
          minimum_quantity: number
          requested_quantity: number
          source_oferta_id: string
          status: string
          subtotal_mxn: number
          suggested: Json
          tax_included: boolean
          unit_price_mxn: number
          upper_valid_quantity: number
          warning_code: string
        }[]
      }
      g4_calculate_product_price_v2_shadow_v2: {
        Args: {
          p_producto_b2b_id: string
          p_quantity: number
          p_rule_set_id: string
        }
        Returns: {
          acquisition_scale_min_qty: number
          acquisition_unit_cost: number
          adjusted_unit_cost: number
          applied_cost_factor: number
          applied_level: number
          applied_multiplier: number
          applied_provider_code: string
          applied_unit_cost: number
          calculation_version: string
          currency: string
          is_valid_quantity: boolean
          lower_valid_quantity: number
          minimum_quantity: number
          requested_quantity: number
          runtime_verified: boolean
          source_oferta_id: string
          status: string
          stock_eligible: boolean
          stock_quantity: number
          stock_updated_at: string
          subtotal_mxn: number
          tax_included: boolean
          unit_price_mxn: number
          upper_valid_quantity: number
          warning_code: string
        }[]
      }
      g4_evidence_bundle_version_v1: {
        Args: { p_offer_id: string; p_provider_id: string; p_sku: string }
        Returns: string
      }
      g4_get_public_product_price_quote_shadow_v1: {
        Args: {
          p_producto_b2b_id: string
          p_quantity: number
          p_rule_set_id: string
        }
        Returns: {
          currency: string
          is_valid_quantity: boolean
          minimum_quantity: number
          price_before_tax_mxn: number
          public_price_status: string
          requested_quantity: number
          shadow_only: boolean
          subtotal_before_tax_mxn: number
        }[]
      }
      g4_is_controlled_pilot_sku_v1: {
        Args: { p_provider_sku: string }
        Returns: boolean
      }
      g4_materialize_price_generation_v1: {
        Args: { p_candidate_id: string }
        Returns: {
          candidate_id: string
          copied_row_count: number
          generation_id: string
          pilot_row_count: number
          status: string
        }[]
      }
      g4_prepare_price_generation_v1: {
        Args: { p_generation_key: string; p_rule_set_id: string }
        Returns: {
          candidate_id: string
          evidence_count: number
          product_count: number
          provider_code: string
          status: string
        }[]
      }
      g4_prepare_price_generation_v2_shadow: {
        Args: {
          p_generation_key: string
          p_probe_quantity: number
          p_provider_skus: string[]
          p_rule_set_id: string
        }
        Returns: {
          candidate_id: string
          evidence_count: number
          product_count: number
          provider_code: string
          status: string
        }[]
      }
      g4_progressive_curve_price_v1: {
        Args: { p_cost: number; p_quantity: number }
        Returns: number
      }
      g4_progressive_minimum_quantity_v1: {
        Args: { p_cost: number; p_supplier_moq: number }
        Returns: number
      }
      g4_progressive_price_v2_shadow_v1: {
        Args: { p_cost: number; p_quantity: number; p_supplier_moq: number }
        Returns: {
          currency: string
          minimum_quantity: number
          shadow_only: boolean
          status: string
          subtotal_mxn: number
          tax_included: boolean
          unit_price_mxn: number
          warning_code: string
        }[]
      }
      g4_rollback_candidate_v1: {
        Args: { p_candidate_id: string }
        Returns: string
      }
      g4_v2_evidence_bundle_version_shadow_v2: {
        Args: {
          p_offer_id: string
          p_provider_id: string
          p_provider_sku: string
        }
        Returns: string
      }
      g4_verified_price_evidence_v1:
        | {
            Args: {
              p_audit_date: string
              p_oferta_id: string
              p_provider_id: string
              p_provider_sku: string
              p_unit_cost: number
            }
            Returns: boolean
          }
        | {
            Args: {
              p_expected_cost: number
              p_offer_id: string
              p_provider_sku: string
            }
            Returns: {
              evidence_id: string
              observed_at: string
              reason: string
              source_document_id: string
              source_document_sha256: string
              verified: boolean
            }[]
          }
      get_catalog_subcategories_with_counts: {
        Args: { p_category_slug?: string; p_collection_slug?: string }
        Returns: {
          category_name: string
          category_slug: string
          product_count: number
          subcategory_name: string
          subcategory_slug: string
        }[]
      }
      get_model_projection_detail_v1: {
        Args: { p_model_key: string; p_variant_sku?: string }
        Returns: {
          availability: string
          canonical_model_name: string
          card_moq: number
          card_price: Json
          category: Json
          default_producto_b2b_id: string
          eligible_variant_count: number
          model_id: string
          model_key: string
          projection_readiness: string
          projection_version: string
          representative_image: Json
          result_grain: string
          result_id: string
          search_match: Json
          selected_variant_sku: string
          selected_variant_value: string
          variants: Json
        }[]
      }
      get_model_projection_detail_v1_base_20261017: {
        Args: { p_model_key: string; p_variant_sku?: string }
        Returns: {
          availability: string
          canonical_model_name: string
          card_moq: number
          card_price: Json
          category: Json
          default_producto_b2b_id: string
          eligible_variant_count: number
          model_id: string
          model_key: string
          projection_readiness: string
          projection_version: string
          representative_image: Json
          result_grain: string
          result_id: string
          search_match: Json
          selected_variant_sku: string
          selected_variant_value: string
          variants: Json
        }[]
      }
      get_public_legacy_variant_context_v1: {
        Args: { p_producto_b2b_id: string }
        Returns: {
          color_code: string
          color_nombre: string
          display_sku: string
          material: string
          oferta_id: string
          producto_b2b_id: string
          sku_scope: string
          stock_qty: number
          stock_status: string
          stored_variant_sku: string
          variant_value: string
        }[]
      }
      get_public_model_variant_offer_identity_v1: {
        Args: {
          p_model_key: string
          p_producto_b2b_id: string
          p_variant_sku: string
          p_variant_value: string
        }
        Returns: {
          oferta_id: string
        }[]
      }
      get_public_product_price_quote: {
        Args: { p_producto_b2b_id: string; p_quantity: number }
        Returns: {
          currency: string
          is_valid_quantity: boolean
          minimum_quantity: number
          price_before_tax_mxn: number
          pricing_generation_id: string
          public_price_status: string
          requested_quantity: number
        }[]
      }
      get_public_product_price_quote_v2: {
        Args: { p_producto_b2b_id: string; p_quantity: number }
        Returns: {
          currency: string
          is_valid_quantity: boolean
          minimum_quantity: number
          price_before_tax_mxn: number
          pricing_generation_id: string
          pricing_policy_version: string
          public_price_status: string
          requested_quantity: number
          total_before_tax_mxn: number
        }[]
      }
      get_public_product_price_tiers: {
        Args: { p_id_interno?: string; p_producto_b2b_id?: string }
        Returns: {
          currency: string
          max_qty: number
          min_qty: number
          precio_unitario_mxn: number
          price_status: string
          tax_included: boolean
        }[]
      }
      get_public_product_variant_context_v1: {
        Args: { p_producto_b2b_id: string }
        Returns: {
          color_code: string
          color_nombre: string
          display_sku: string
          material: string
          oferta_id: string
          producto_b2b_id: string
          sku_scope: string
          stock_qty: number
          stock_status: string
          variant_value: string
        }[]
      }
      has_role: {
        Args: { _role: Database["public"]["Enums"]["app_role"]; _uid: string }
        Returns: boolean
      }
      is_staff: { Args: { _uid: string }; Returns: boolean }
      next_formal_quote_folio: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      normalize_catalog_text: { Args: { input_text: string }; Returns: string }
      pe_forpromotional_abort_candidate_v2: {
        Args: {
          p_candidate_id: string
          p_error: string
          p_result: Json
          p_run_id: string
        }
        Returns: Json
      }
      pe_forpromotional_api_number_v3: {
        Args: { p_value: Json }
        Returns: number
      }
      pe_forpromotional_apply_suspension_v1: {
        Args: {
          p_actor: string
          p_candidate: string
          p_evidence_ref: string
          p_expected_offers: number
          p_expected_products: number
          p_reason: string
          p_scope_sha256: string
          p_source_sha256: string
          p_valid_until: string
        }
        Returns: Json
      }
      pe_forpromotional_assert_candidate_v3: {
        Args: { p_candidate_id: string }
        Returns: undefined
      }
      pe_forpromotional_assert_cost_v3: {
        Args: {
          p_candidate: Omit<
            Database["public"]["Tables"]["forpromotional_atomic_candidates"]["Row"],
            Database["public"]["Tables"]["forpromotional_atomic_candidates"]["ComputedFields"]
          >
          p_cost: Omit<
            Database["public"]["Tables"]["forpromotional_atomic_cost_shadow"]["Row"],
            Database["public"]["Tables"]["forpromotional_atomic_cost_shadow"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      pe_forpromotional_assert_manifest_v3: {
        Args: {
          p_candidate_id: string
          p_duplicates: number
          p_fingerprint: string
          p_records: number
          p_unique: number
          p_version: number
        }
        Returns: undefined
      }
      pe_forpromotional_assert_variant_v3: {
        Args: {
          p_candidate: Omit<
            Database["public"]["Tables"]["forpromotional_atomic_candidates"]["Row"],
            Database["public"]["Tables"]["forpromotional_atomic_candidates"]["ComputedFields"]
          >
          p_variant: Omit<
            Database["public"]["Tables"]["forpromotional_atomic_variant_shadow"]["Row"],
            Database["public"]["Tables"]["forpromotional_atomic_variant_shadow"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      pe_forpromotional_bind_snapshot_v3: {
        Args: {
          p_candidate_id: string
          p_duplicate_count: number
          p_fingerprint: string
          p_fingerprint_version: number
          p_manifest?: Json
          p_offset: number
          p_record_count: number
          p_unique_count: number
        }
        Returns: Json
      }
      pe_forpromotional_canonical_json_v3: {
        Args: { p_value: Json }
        Returns: string
      }
      pe_forpromotional_capture_batch_v2: {
        Args: {
          p_candidate_id: string
          p_claim_id: string
          p_fingerprint: string
          p_offset: number
          p_records: Json
        }
        Returns: Json
      }
      pe_forpromotional_capture_begin_v2: {
        Args: {
          p_candidate_id: string
          p_claim_id: string
          p_fingerprint: string
          p_manifest: Json
          p_record_count: number
        }
        Returns: Json
      }
      pe_forpromotional_capture_finalize_v2: {
        Args: {
          p_candidate_id: string
          p_claim_id: string
          p_fingerprint: string
        }
        Returns: Json
      }
      pe_forpromotional_capture_source_v1: {
        Args: {
          p_candidate_id: string
          p_claim_id: string
          p_fingerprint: string
          p_manifest: Json
          p_records: Json
        }
        Returns: Json
      }
      pe_forpromotional_claim_source_v1: {
        Args: { p_candidate_id: string }
        Returns: Json
      }
      pe_forpromotional_complete_snapshot_v3: {
        Args: {
          p_candidate_id: string
          p_fingerprint: string
          p_fingerprint_version: number
        }
        Returns: Json
      }
      pe_forpromotional_complete_source_v1: {
        Args: { p_candidate_id: string; p_fingerprint: string }
        Returns: Json
      }
      pe_forpromotional_cycle_activate_v1: {
        Args: { p_candidate_id: string }
        Returns: Json
      }
      pe_forpromotional_cycle_begin_daily_v1: {
        Args: { p_idempotency_key: string; p_trigger: string }
        Returns: Json
      }
      pe_forpromotional_cycle_begin_v1: {
        Args: { p_idempotency_key: string; p_trigger?: string }
        Returns: Json
      }
      pe_forpromotional_cycle_certify_v1: {
        Args: { p_candidate_id: string }
        Returns: Json
      }
      pe_forpromotional_cycle_finish_v1: {
        Args: {
          p_error?: string
          p_result?: Json
          p_run_id: string
          p_status: string
        }
        Returns: Json
      }
      pe_forpromotional_cycle_rollback_v1: {
        Args: { p_candidate_id: string }
        Returns: Json
      }
      pe_forpromotional_enabled_flag_v3: {
        Args: { p_value: Json }
        Returns: boolean
      }
      pe_forpromotional_identity_part_v3: {
        Args: { p_mode: string; p_value: Json }
        Returns: string
      }
      pe_forpromotional_js_trim_v3: {
        Args: { p_text: string }
        Returns: string
      }
      pe_forpromotional_number_v3: { Args: { p_value: Json }; Returns: number }
      pe_forpromotional_read_source_v1: {
        Args: { p_candidate_id: string; p_limit: number; p_offset: number }
        Returns: Json
      }
      pe_forpromotional_reconcile_candidate_v1: {
        Args: { p_candidate_id: string }
        Returns: Json
      }
      pe_forpromotional_recover_cycle_v2: {
        Args: {
          p_action: string
          p_candidate_id: string
          p_incident_ref: string
          p_run_id: string
          p_worker_stopped: boolean
        }
        Returns: Json
      }
      pe_forpromotional_resolve_api_cost_v3: {
        Args: { p_record: Json }
        Returns: Json
      }
      pe_forpromotional_resume_suspension_v1: {
        Args: {
          p_actor: string
          p_batch: string
          p_evidence_ref: string
          p_offer_ids: string[]
          p_reason: string
          p_recovery_candidate: string
          p_source_sha256: string
          p_valid_until: string
        }
        Returns: Json
      }
      pe_forpromotional_sha256_v3: { Args: { p_text: string }; Returns: string }
      pe_forpromotional_source_table_state_v1: {
        Args: { p_table: unknown }
        Returns: Json
      }
      pe_forpromotional_suspension_cache_hash_v1: {
        Args: { p_generation: string }
        Returns: string
      }
      pe_forpromotional_suspension_lock_v1: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      pe_forpromotional_variant_hash_v3: {
        Args: { p_key: string; p_records: Json }
        Returns: string
      }
      pe_forpromotional_variant_key_v3: {
        Args: { p_record: Json }
        Returns: string
      }
      product_has_available_stock: {
        Args: { p_variantes: Json }
        Returns: boolean
      }
      publish_catalog_price_v2_generation: {
        Args: { p_generation_id: string }
        Returns: {
          generation_id: string
          is_current: boolean
          published_at: string
          release_id: string
          reused: boolean
        }[]
      }
      release_stock_refresh_lock: {
        Args: { p_lock_token: string; p_scope: string }
        Returns: boolean
      }
      renew_stock_refresh_lock: {
        Args: { p_lock_token: string; p_scope: string; p_ttl_seconds?: number }
        Returns: boolean
      }
      replace_g4_product_price_scales_v1: {
        Args: { p_escalas: Json; p_oferta_id: string; p_proveedor_id: string }
        Returns: number
      }
      rollback_catalog_price_v2_to_legacy: {
        Args: Record<PropertyKey, never>
        Returns: {
          generation_id: string
          release_id: string
          rolled_back: boolean
          superseded_at: string
        }[]
      }
      set_cotizacion_lead_follow_up: {
        Args: { p_cotizacion_lead_id: string; p_next_follow_up_at: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      submit_project_brief_internal: {
        Args: {
          p_datos_cliente: Json
          p_email?: string
          p_phone?: string
          p_privacy_consent?: boolean
          p_request_fingerprint: string
          p_request_id: string
        }
        Returns: {
          quote_id: string
          result: string
        }[]
      }
      submit_project_brief_internal_core: {
        Args: {
          p_datos_cliente: Json
          p_email?: string
          p_phone?: string
          p_privacy_consent?: boolean
          p_request_fingerprint: string
          p_request_id: string
        }
        Returns: {
          quote_id: string
          result: string
        }[]
      }
      submit_public_quote_request: {
        Args: {
          p_contact: Json
          p_items: Json
          p_quote_format: string
          p_request_id: string
        }
        Returns: {
          item_count: number
          pricing_mode: string
          quote_id: string
          request_quote_item_count: number
          reused: boolean
          total_estimated: number
        }[]
      }
    }
    Enums: {
      activity_outcome:
        | "sin_respuesta"
        | "interesado"
        | "no_interesado"
        | "solicita_cotizacion"
        | "solicita_muestra"
        | "solicita_ajuste"
        | "aprobado"
        | "pospuesto"
        | "perdido"
        | "ganado"
        | "no_contesto"
        | "pidio_informacion"
        | "pidio_cotizacion"
        | "llamar_despues"
      activity_priority: "baja" | "media" | "alta" | "urgente"
      activity_type:
        | "llamada"
        | "whatsapp"
        | "email"
        | "reunion"
        | "seguimiento_cotizacion"
        | "envio_catalogo"
        | "envio_mockup"
        | "revision_arte"
        | "seguimiento_pago"
        | "seguimiento_produccion"
        | "seguimiento_entrega"
        | "recompra"
      app_role: "admin" | "sales_manager" | "sales_agent" | "viewer"
      branding_goal:
        | "reconocimiento_marca"
        | "fidelizacion_clientes"
        | "regalo_corporativo"
        | "evento_feria"
        | "campana_publicitaria"
        | "onboarding_colaboradores"
        | "lanzamiento_producto"
        | "comunicacion_interna"
      budget_range:
        | "menos_10000"
        | "10000_30000"
        | "30000_75000"
        | "75000_150000"
        | "mas_150000"
        | "por_definir"
      chat_message_role: "visitor" | "assistant" | "system" | "agent"
      client_status:
        | "prospecto"
        | "activo"
        | "inactivo"
        | "perdido"
        | "recompra_futura"
      client_type:
        | "corporativo"
        | "agencia_marketing"
        | "pyme"
        | "evento_feria"
        | "gobierno"
        | "educacion"
        | "cliente_recurrente"
        | "prospecto_frio"
      contact_channel: "whatsapp" | "llamada" | "email" | "reunion"
      customization_method:
        | "serigrafia"
        | "tampografia"
        | "sublimacion"
        | "grabado_laser"
        | "bordado"
        | "full_color"
        | "sin_personalizacion"
        | "por_definir"
      deal_stage:
        | "nuevo_lead"
        | "calificado"
        | "necesidades_detectadas"
        | "productos_sugeridos"
        | "cotizacion_enviada"
        | "seguimiento"
        | "mockup_solicitado"
        | "arte_en_aprobacion"
        | "negociacion"
        | "orden_compra_recibida"
        | "produccion"
        | "entrega"
        | "ganado"
        | "perdido"
        | "recompra_futura"
      import_batch_status:
        | "pendiente"
        | "procesando"
        | "completado"
        | "parcial"
        | "fallido"
      lead_source:
        | "cotizacion_web"
        | "whatsapp"
        | "formulario"
        | "google_ads"
        | "facebook"
        | "llamada_manual"
        | "csv_import"
        | "referido"
        | "evento"
        | "directorio"
        | "base_propia"
        | "chat_web"
        | "asistente_virtual"
      lead_status:
        | "nuevo"
        | "asignado"
        | "contactado"
        | "interesado"
        | "no_contesta"
        | "llamar_despues"
        | "no_interesado"
        | "convertido"
        | "descartado"
      urgency_level: "normal" | "urgente" | "express"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      activity_outcome: [
        "sin_respuesta",
        "interesado",
        "no_interesado",
        "solicita_cotizacion",
        "solicita_muestra",
        "solicita_ajuste",
        "aprobado",
        "pospuesto",
        "perdido",
        "ganado",
        "no_contesto",
        "pidio_informacion",
        "pidio_cotizacion",
        "llamar_despues",
      ],
      activity_priority: ["baja", "media", "alta", "urgente"],
      activity_type: [
        "llamada",
        "whatsapp",
        "email",
        "reunion",
        "seguimiento_cotizacion",
        "envio_catalogo",
        "envio_mockup",
        "revision_arte",
        "seguimiento_pago",
        "seguimiento_produccion",
        "seguimiento_entrega",
        "recompra",
      ],
      app_role: ["admin", "sales_manager", "sales_agent", "viewer"],
      branding_goal: [
        "reconocimiento_marca",
        "fidelizacion_clientes",
        "regalo_corporativo",
        "evento_feria",
        "campana_publicitaria",
        "onboarding_colaboradores",
        "lanzamiento_producto",
        "comunicacion_interna",
      ],
      budget_range: [
        "menos_10000",
        "10000_30000",
        "30000_75000",
        "75000_150000",
        "mas_150000",
        "por_definir",
      ],
      chat_message_role: ["visitor", "assistant", "system", "agent"],
      client_status: [
        "prospecto",
        "activo",
        "inactivo",
        "perdido",
        "recompra_futura",
      ],
      client_type: [
        "corporativo",
        "agencia_marketing",
        "pyme",
        "evento_feria",
        "gobierno",
        "educacion",
        "cliente_recurrente",
        "prospecto_frio",
      ],
      contact_channel: ["whatsapp", "llamada", "email", "reunion"],
      customization_method: [
        "serigrafia",
        "tampografia",
        "sublimacion",
        "grabado_laser",
        "bordado",
        "full_color",
        "sin_personalizacion",
        "por_definir",
      ],
      deal_stage: [
        "nuevo_lead",
        "calificado",
        "necesidades_detectadas",
        "productos_sugeridos",
        "cotizacion_enviada",
        "seguimiento",
        "mockup_solicitado",
        "arte_en_aprobacion",
        "negociacion",
        "orden_compra_recibida",
        "produccion",
        "entrega",
        "ganado",
        "perdido",
        "recompra_futura",
      ],
      import_batch_status: [
        "pendiente",
        "procesando",
        "completado",
        "parcial",
        "fallido",
      ],
      lead_source: [
        "cotizacion_web",
        "whatsapp",
        "formulario",
        "google_ads",
        "facebook",
        "llamada_manual",
        "csv_import",
        "referido",
        "evento",
        "directorio",
        "base_propia",
        "chat_web",
        "asistente_virtual",
      ],
      lead_status: [
        "nuevo",
        "asignado",
        "contactado",
        "interesado",
        "no_contesta",
        "llamar_despues",
        "no_interesado",
        "convertido",
        "descartado",
      ],
      urgency_level: ["normal", "urgente", "express"],
    },
  },
} as const
