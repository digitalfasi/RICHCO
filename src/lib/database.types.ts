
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
            "addresses": {
                  Row: {
                    "city": string,"country_code": string,"created_at": string,"id": string,"is_default": boolean,"label": string | null,"line1": string,"line2": string | null,"phone": string,"postal_code": string,"recipient_name": string,"state": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city": string,"country_code"?: string,"created_at"?: string,"id"?: string,"is_default"?: boolean,"label"?: string | null,"line1": string,"line2"?: string | null,"phone": string,"postal_code": string,"recipient_name": string,"state": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "city"?: string,"country_code"?: string,"created_at"?: string,"id"?: string,"is_default"?: boolean,"label"?: string | null,"line1"?: string,"line2"?: string | null,"phone"?: string,"postal_code"?: string,"recipient_name"?: string,"state"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": number,"new_data": Json | null,"old_data": Json | null,"row_key": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"row_key"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"row_key"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"banners": {
                  Row: {
                    "created_at": string,"ends_at": string | null,"id": string,"is_demo": boolean,"link_href": string | null,"message": string,"placement": string,"position": number,"starts_at": string | null,"status": Database["public"]['Enums']["content_status"],"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_at"?: string | null,"id"?: string,"is_demo"?: boolean,"link_href"?: string | null,"message": string,"placement": string,"position"?: number,"starts_at"?: string | null,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"ends_at"?: string | null,"id"?: string,"is_demo"?: boolean,"link_href"?: string | null,"message"?: string,"placement"?: string,"position"?: number,"starts_at"?: string | null,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"cart_items": {
                  Row: {
                    "created_at": string,"quantity": number,"updated_at": string,"user_id": string,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"quantity": number,"updated_at"?: string,"user_id": string,"variant_id": string
                  }
                  Update: {
                    "created_at"?: string,"quantity"?: number,"updated_at"?: string,"user_id"?: string,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cart_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cart_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_availability"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"collections": {
                  Row: {
                    "created_at": string,"description": string | null,"hero_path": string | null,"id": string,"is_active": boolean | null,"is_demo": boolean,"kind": Database["public"]['Enums']["collection_kind"],"mobile_hero_path": string | null,"name": string,"seo_description": string | null,"seo_title": string | null,"slug": string,"sort_order": number,"status": Database["public"]['Enums']["content_status"],"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"hero_path"?: string | null,"id"?: string,"is_active"?: never,"is_demo"?: boolean,"kind"?: Database["public"]['Enums']["collection_kind"],"mobile_hero_path"?: string | null,"name": string,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"sort_order"?: number,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"hero_path"?: string | null,"id"?: string,"is_active"?: never,"is_demo"?: boolean,"kind"?: Database["public"]['Enums']["collection_kind"],"mobile_hero_path"?: string | null,"name"?: string,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"sort_order"?: number,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"content_drafts": {
                  Row: {
                    "data": NonNullable<Json>,"entity_id": string,"kind": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "data": NonNullable<Json>,"entity_id": string,"kind": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "data"?: NonNullable<Json>,"entity_id"?: string,"kind"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"email_outbox": {
                  Row: {
                    "attempts": number,"created_at": string,"html": string,"id": string,"last_error": string | null,"next_attempt_at": string,"order_id": string | null,"provider_id": string | null,"sent_at": string | null,"status": string,"subject": string,"template": string,"text_body": string,"to_email": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"html": string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"order_id"?: string | null,"provider_id"?: string | null,"sent_at"?: string | null,"status"?: string,"subject": string,"template": string,"text_body": string,"to_email": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"html"?: string,"id"?: string,"last_error"?: string | null,"next_attempt_at"?: string,"order_id"?: string | null,"provider_id"?: string | null,"sent_at"?: string | null,"status"?: string,"subject"?: string,"template"?: string,"text_body"?: string,"to_email"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_outbox_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"inventory": {
                  Row: {
                    "low_stock_threshold": number,"quantity": number,"reserved": number,"updated_at": string,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "low_stock_threshold"?: number,"quantity"?: number,"reserved"?: number,"updated_at"?: string,"variant_id": string
                  }
                  Update: {
                    "low_stock_threshold"?: number,"quantity"?: number,"reserved"?: number,"updated_at"?: string,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: true
      referencedRelation: "variant_availability"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"inventory_adjustments": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"delta": number,"id": string,"quantity_after": number,"reason": string,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"delta": number,"id"?: string,"quantity_after": number,"reason": string,"variant_id": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"delta"?: number,"id"?: string,"quantity_after"?: number,"reason"?: string,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_adjustments_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_adjustments_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_availability"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"journal_articles": {
                  Row: {
                    "author": string | null,"body_format": string,"body_md": string,"card_path": string | null,"cover_alt": string | null,"cover_path": string | null,"created_at": string,"excerpt": string | null,"id": string,"is_demo": boolean,"kicker": string | null,"published_at": string | null,"seo_description": string | null,"seo_title": string | null,"slug": string,"sort_order": number,"status": Database["public"]['Enums']["content_status"],"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "author"?: string | null,"body_format"?: string,"body_md"?: string,"card_path"?: string | null,"cover_alt"?: string | null,"cover_path"?: string | null,"created_at"?: string,"excerpt"?: string | null,"id"?: string,"is_demo"?: boolean,"kicker"?: string | null,"published_at"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"sort_order"?: number,"status"?: Database["public"]['Enums']["content_status"],"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "author"?: string | null,"body_format"?: string,"body_md"?: string,"card_path"?: string | null,"cover_alt"?: string | null,"cover_path"?: string | null,"created_at"?: string,"excerpt"?: string | null,"id"?: string,"is_demo"?: boolean,"kicker"?: string | null,"published_at"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"sort_order"?: number,"status"?: Database["public"]['Enums']["content_status"],"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"media_assets": {
                  Row: {
                    "alt_text": string | null,"bucket": string,"bytes": number | null,"created_at": string,"created_by": string | null,"height": number | null,"id": string,"is_demo": boolean,"mime_type": string | null,"path": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_text"?: string | null,"bucket": string,"bytes"?: number | null,"created_at"?: string,"created_by"?: string | null,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"mime_type"?: string | null,"path": string,"width"?: number | null
                  }
                  Update: {
                    "alt_text"?: string | null,"bucket"?: string,"bytes"?: number | null,"created_at"?: string,"created_by"?: string | null,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"mime_type"?: string | null,"path"?: string,"width"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"navigation_items": {
                  Row: {
                    "created_at": string,"group_label": string | null,"group_position": number,"href": string,"id": string,"is_demo": boolean,"label": string,"menu": string,"position": number,"status": Database["public"]['Enums']["content_status"],"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_label"?: string | null,"group_position"?: number,"href": string,"id"?: string,"is_demo"?: boolean,"label": string,"menu": string,"position"?: number,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"group_label"?: string | null,"group_position"?: number,"href"?: string,"id"?: string,"is_demo"?: boolean,"label"?: string,"menu"?: string,"position"?: number,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"order_items": {
                  Row: {
                    "color": string | null,"id": string,"image_path": string | null,"line_total_paise": number | null,"order_id": string,"policy_snapshot": Json | null,"product_id": string,"product_name": string,"quantity": number,"restocked": boolean,"return_exchange_note": string | null,"return_exchange_status": string | null,"return_exchange_updated_at": string | null,"return_exchange_updated_by": string | null,"size_label": string,"sku": string,"unit_price_paise": number,"variant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string | null,"id"?: string,"image_path"?: string | null,"line_total_paise"?: never,"order_id": string,"policy_snapshot"?: Json | null,"product_id": string,"product_name": string,"quantity": number,"restocked"?: boolean,"return_exchange_note"?: string | null,"return_exchange_status"?: string | null,"return_exchange_updated_at"?: string | null,"return_exchange_updated_by"?: string | null,"size_label": string,"sku": string,"unit_price_paise": number,"variant_id": string
                  }
                  Update: {
                    "color"?: string | null,"id"?: string,"image_path"?: string | null,"line_total_paise"?: never,"order_id"?: string,"policy_snapshot"?: Json | null,"product_id"?: string,"product_name"?: string,"quantity"?: number,"restocked"?: boolean,"return_exchange_note"?: string | null,"return_exchange_status"?: string | null,"return_exchange_updated_at"?: string | null,"return_exchange_updated_by"?: string | null,"size_label"?: string,"sku"?: string,"unit_price_paise"?: number,"variant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "product_variants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_variant_id_fkey"
      columns: ["variant_id"]
isOneToOne: false
      referencedRelation: "variant_availability"
      referencedColumns: ["variant_id"]
    }
                  ]
                },"order_status_history": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"from_status": Database["public"]['Enums']["order_status"] | null,"id": number,"note": string | null,"order_id": string,"to_status": Database["public"]['Enums']["order_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"from_status"?: Database["public"]['Enums']["order_status"] | null,"id"?: never,"note"?: string | null,"order_id": string,"to_status": Database["public"]['Enums']["order_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"from_status"?: Database["public"]['Enums']["order_status"] | null,"id"?: never,"note"?: string | null,"order_id"?: string,"to_status"?: Database["public"]['Enums']["order_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_status_history_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "amount_paid_paise": number,"cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"currency": string,"customer_note": string | null,"delivered_at": string | null,"discount_paise": number,"email": string | null,"id": string,"idempotency_key": string | null,"order_number": string,"paid_at": string | null,"payment_method": string,"payment_status": Database["public"]['Enums']["order_payment_status"],"policy_snapshot": Json | null,"refund_required": boolean,"return_exchange_note": string | null,"return_exchange_status": string | null,"return_exchange_updated_at": string | null,"return_exchange_updated_by": string | null,"shipped_at": string | null,"shipping_address": NonNullable<Json>,"shipping_paise": number,"status": Database["public"]['Enums']["order_status"],"subtotal_paise": number,"tax_included_paise": number,"total_paise": number,"tracking_carrier": string | null,"tracking_number": string | null,"updated_at": string,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paid_paise"?: number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"currency"?: string,"customer_note"?: string | null,"delivered_at"?: string | null,"discount_paise"?: number,"email"?: string | null,"id"?: string,"idempotency_key"?: string | null,"order_number"?: string,"paid_at"?: string | null,"payment_method"?: string,"payment_status"?: Database["public"]['Enums']["order_payment_status"],"policy_snapshot"?: Json | null,"refund_required"?: boolean,"return_exchange_note"?: string | null,"return_exchange_status"?: string | null,"return_exchange_updated_at"?: string | null,"return_exchange_updated_by"?: string | null,"shipped_at"?: string | null,"shipping_address": NonNullable<Json>,"shipping_paise"?: number,"status"?: Database["public"]['Enums']["order_status"],"subtotal_paise": number,"tax_included_paise"?: number,"total_paise": number,"tracking_carrier"?: string | null,"tracking_number"?: string | null,"updated_at"?: string,"user_id": string,"version"?: number
                  }
                  Update: {
                    "amount_paid_paise"?: number,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"currency"?: string,"customer_note"?: string | null,"delivered_at"?: string | null,"discount_paise"?: number,"email"?: string | null,"id"?: string,"idempotency_key"?: string | null,"order_number"?: string,"paid_at"?: string | null,"payment_method"?: string,"payment_status"?: Database["public"]['Enums']["order_payment_status"],"policy_snapshot"?: Json | null,"refund_required"?: boolean,"return_exchange_note"?: string | null,"return_exchange_status"?: string | null,"return_exchange_updated_at"?: string | null,"return_exchange_updated_by"?: string | null,"shipped_at"?: string | null,"shipping_address"?: NonNullable<Json>,"shipping_paise"?: number,"status"?: Database["public"]['Enums']["order_status"],"subtotal_paise"?: number,"tax_included_paise"?: number,"total_paise"?: number,"tracking_carrier"?: string | null,"tracking_number"?: string | null,"updated_at"?: string,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"otp_consumed_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"phone_e164": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"phone_e164": string,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"phone_e164"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pages": {
                  Row: {
                    "created_at": string,"id": string,"is_demo": boolean,"published_at": string | null,"sections": NonNullable<Json>,"seo_description": string | null,"seo_title": string | null,"slug": string,"status": Database["public"]['Enums']["content_status"],"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"published_at"?: string | null,"sections"?: NonNullable<Json>,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["content_status"],"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"published_at"?: string | null,"sections"?: NonNullable<Json>,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["content_status"],"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"payment_webhook_events": {
                  Row: {
                    "attempts": number,"error": string | null,"event_type": string,"id": string,"payload": NonNullable<Json>,"processed_at": string | null,"provider_event_id": string,"received_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"error"?: string | null,"event_type": string,"id"?: string,"payload": NonNullable<Json>,"processed_at"?: string | null,"provider_event_id": string,"received_at"?: string,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"error"?: string | null,"event_type"?: string,"id"?: string,"payload"?: NonNullable<Json>,"processed_at"?: string | null,"provider_event_id"?: string,"received_at"?: string,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"collected_amount_paise": number | null,"collected_at": string | null,"collected_by": string | null,"created_at": string,"currency": string,"error_code": string | null,"error_description": string | null,"id": string,"method": string | null,"order_id": string,"provider": string,"provider_order_id": string | null,"provider_payment_id": string | null,"signature_verified": boolean,"status": Database["public"]['Enums']["payment_state"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"collected_amount_paise"?: number | null,"collected_at"?: string | null,"collected_by"?: string | null,"created_at"?: string,"currency"?: string,"error_code"?: string | null,"error_description"?: string | null,"id"?: string,"method"?: string | null,"order_id": string,"provider"?: string,"provider_order_id"?: string | null,"provider_payment_id"?: string | null,"signature_verified"?: boolean,"status"?: Database["public"]['Enums']["payment_state"],"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"collected_amount_paise"?: number | null,"collected_at"?: string | null,"collected_by"?: string | null,"created_at"?: string,"currency"?: string,"error_code"?: string | null,"error_description"?: string | null,"id"?: string,"method"?: string | null,"order_id"?: string,"provider"?: string,"provider_order_id"?: string | null,"provider_payment_id"?: string | null,"signature_verified"?: boolean,"status"?: Database["public"]['Enums']["payment_state"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_order_id_fkey"
      columns: ["order_id"]
isOneToOne: true
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"product_attributes": {
                  Row: {
                    "key": string,"position": number,"product_id": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"position"?: number,"product_id": string,"value": string
                  }
                  Update: {
                    "key"?: string,"position"?: number,"product_id"?: string,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_attributes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_collections": {
                  Row: {
                    "collection_id": string,"position": number,"product_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "collection_id": string,"position"?: number,"product_id": string
                  }
                  Update: {
                    "collection_id"?: string,"position"?: number,"product_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_collections_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_collections_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_images": {
                  Row: {
                    "alt_text": string | null,"created_at": string,"id": string,"is_card": boolean,"is_hero": boolean,"is_hover": boolean,"media_asset_id": string | null,"position": number,"product_id": string,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_text"?: string | null,"created_at"?: string,"id"?: string,"is_card"?: boolean,"is_hero"?: boolean,"is_hover"?: boolean,"media_asset_id"?: string | null,"position": number,"product_id": string,"storage_path": string
                  }
                  Update: {
                    "alt_text"?: string | null,"created_at"?: string,"id"?: string,"is_card"?: boolean,"is_hero"?: boolean,"is_hover"?: boolean,"media_asset_id"?: string | null,"position"?: number,"product_id"?: string,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_images_media_asset_id_fkey"
      columns: ["media_asset_id"]
isOneToOne: false
      referencedRelation: "media_assets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_images_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_review_media": {
                  Row: {
                    "bytes": number,"created_at": string,"id": string,"media_type": string,"mime_type": string,"review_id": string,"sort_order": number,"storage_path": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bytes": number,"created_at"?: string,"id"?: string,"media_type": string,"mime_type": string,"review_id": string,"sort_order"?: number,"storage_path": string,"user_id": string
                  }
                  Update: {
                    "bytes"?: number,"created_at"?: string,"id"?: string,"media_type"?: string,"mime_type"?: string,"review_id"?: string,"sort_order"?: number,"storage_path"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_review_media_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "product_reviews"
      referencedColumns: ["id"]
    }
                  ]
                },"product_reviews": {
                  Row: {
                    "admin_reply": string | null,"admin_reply_at": string | null,"admin_reply_by": string | null,"author_name": string,"body": string,"created_at": string,"deleted_at": string | null,"deleted_by": string | null,"id": string,"moderated_at": string | null,"moderated_by": string | null,"product_id": string,"rating": number,"status": Database["public"]['Enums']["review_status"],"title": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_reply"?: string | null,"admin_reply_at"?: string | null,"admin_reply_by"?: string | null,"author_name": string,"body": string,"created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"moderated_at"?: string | null,"moderated_by"?: string | null,"product_id": string,"rating": number,"status"?: Database["public"]['Enums']["review_status"],"title"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "admin_reply"?: string | null,"admin_reply_at"?: string | null,"admin_reply_by"?: string | null,"author_name"?: string,"body"?: string,"created_at"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"id"?: string,"moderated_at"?: string | null,"moderated_by"?: string | null,"product_id"?: string,"rating"?: number,"status"?: Database["public"]['Enums']["review_status"],"title"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_reviews_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_size_guides": {
                  Row: {
                    "columns": NonNullable<Json>,"created_at": string,"description": string | null,"fit_recommendation": string | null,"id": string,"instructions": string | null,"is_enabled": boolean,"measurement_unit": string,"product_id": string,"rows": NonNullable<Json>,"size_system": string,"title": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "columns"?: NonNullable<Json>,"created_at"?: string,"description"?: string | null,"fit_recommendation"?: string | null,"id"?: string,"instructions"?: string | null,"is_enabled"?: boolean,"measurement_unit"?: string,"product_id": string,"rows"?: NonNullable<Json>,"size_system"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "columns"?: NonNullable<Json>,"created_at"?: string,"description"?: string | null,"fit_recommendation"?: string | null,"id"?: string,"instructions"?: string | null,"is_enabled"?: boolean,"measurement_unit"?: string,"product_id"?: string,"rows"?: NonNullable<Json>,"size_system"?: string,"title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_size_guides_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_variants": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"price_override_paise": number | null,"product_id": string,"size_label": string,"sku": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"price_override_paise"?: number | null,"product_id": string,"size_label": string,"sku": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"price_override_paise"?: number | null,"product_id"?: string,"size_label"?: string,"sku"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "archived_at": string | null,"badge": string | null,"color": string | null,"compare_at_price_paise": number | null,"created_at": string,"description": string | null,"featured_rank": number | null,"gender": Database["public"]['Enums']["gender_t"],"id": string,"is_active": boolean | null,"is_demo": boolean,"is_featured": boolean,"is_new_arrival": boolean,"legacy_id": string | null,"material": string | null,"name": string,"occasion": string | null,"payment_policy": string | null,"price_paise": number,"published_at": string | null,"return_exchange_policy": string | null,"seo_description": string | null,"seo_title": string | null,"shipping_policy": string | null,"slug": string,"sort_order": number,"status": Database["public"]['Enums']["content_status"],"style": string | null,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"badge"?: string | null,"color"?: string | null,"compare_at_price_paise"?: number | null,"created_at"?: string,"description"?: string | null,"featured_rank"?: number | null,"gender": Database["public"]['Enums']["gender_t"],"id"?: string,"is_active"?: never,"is_demo"?: boolean,"is_featured"?: boolean,"is_new_arrival"?: boolean,"legacy_id"?: string | null,"material"?: string | null,"name": string,"occasion"?: string | null,"payment_policy"?: string | null,"price_paise": number,"published_at"?: string | null,"return_exchange_policy"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"shipping_policy"?: string | null,"slug": string,"sort_order"?: number,"status"?: Database["public"]['Enums']["content_status"],"style"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "archived_at"?: string | null,"badge"?: string | null,"color"?: string | null,"compare_at_price_paise"?: number | null,"created_at"?: string,"description"?: string | null,"featured_rank"?: number | null,"gender"?: Database["public"]['Enums']["gender_t"],"id"?: string,"is_active"?: never,"is_demo"?: boolean,"is_featured"?: boolean,"is_new_arrival"?: boolean,"legacy_id"?: string | null,"material"?: string | null,"name"?: string,"occasion"?: string | null,"payment_policy"?: string | null,"price_paise"?: number,"published_at"?: string | null,"return_exchange_policy"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"shipping_policy"?: string | null,"slug"?: string,"sort_order"?: number,"status"?: Database["public"]['Enums']["content_status"],"style"?: string | null,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string | null,"id": string,"marketing_opt_in": boolean,"phone": string | null,"phone_e164": string | null,"phone_verified_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name"?: string | null,"id": string,"marketing_opt_in"?: boolean,"phone"?: string | null,"phone_e164"?: string | null,"phone_verified_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string | null,"id"?: string,"marketing_opt_in"?: boolean,"phone"?: string | null,"phone_e164"?: string | null,"phone_verified_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"refunds": {
                  Row: {
                    "amount_paise": number,"created_at": string,"created_by": string | null,"id": string,"order_id": string,"order_item_id": string | null,"payment_id": string,"processed_at": string | null,"provider_refund_id": string,"reason": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"order_id": string,"order_item_id"?: string | null,"payment_id": string,"processed_at"?: string | null,"provider_refund_id": string,"reason"?: string | null,"status": string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"order_id"?: string,"order_item_id"?: string | null,"payment_id"?: string,"processed_at"?: string | null,"provider_refund_id"?: string,"reason"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_order_item_id_fkey"
      columns: ["order_item_id"]
isOneToOne: false
      referencedRelation: "order_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {
                    "description": string,"is_public": boolean,"key": string,"staff_editable": boolean,"status": Database["public"]['Enums']["setting_status"],"updated_at": string,"updated_by": string | null,"value": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"is_public"?: boolean,"key": string,"staff_editable"?: boolean,"status"?: Database["public"]['Enums']["setting_status"],"updated_at"?: string,"updated_by"?: string | null,"value"?: Json | null
                  }
                  Update: {
                    "description"?: string,"is_public"?: boolean,"key"?: string,"staff_editable"?: boolean,"status"?: Database["public"]['Enums']["setting_status"],"updated_at"?: string,"updated_by"?: string | null,"value"?: Json | null
                  }
                  Relationships: [
                    
                  ]
                },"user_roles": {
                  Row: {
                    "granted_at": string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"wishlist_items": {
                  Row: {
                    "created_at": string,"product_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"product_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"product_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wishlist_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "variant_availability": {
                  Row: {
                    "in_stock": boolean | null,"low_stock": boolean | null,"product_id": string,"variant_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "product_variants_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "_history":
{ Args: { "p_actor": string,"p_from": Database["public"]['Enums']["order_status"],"p_note": string,"p_order": string,"p_to": Database["public"]['Enums']["order_status"] }; Returns: undefined
                           },
"_release_order":
{ Args: { "p_actor": string,"p_order": string,"p_reason": string }; Returns: undefined
                           },
"_setting_int":
{ Args: { "p_key": string }; Returns: number
                           },
"adjust_inventory":
{ Args: { "p_delta": number,"p_reason": string,"p_variant": string }; Returns: number
                           },
"admin_archive_demo_content":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_dashboard_overview":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"admin_dashboard_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_list_users":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_q"?: string }; Returns: Json
                           },
"admin_media_usage":
{ Args: { "p_bucket": string,"p_path": string }; Returns: Json
                           },
"admin_publish_article":
{ Args: { "p_expected_version": number,"p_id": string }; Returns: Json
                           },
"admin_publish_page":
{ Args: { "p_expected_version": number,"p_id": string }; Returns: Json
                           },
"admin_save_draft":
{ Args: { "p_expected_version": number,"p_id": string,"p_kind": string,"p_patch": Json }; Returns: Json
                           },
"admin_save_product":
{ Args: { "p": Json,"p_expected_version"?: number }; Returns: Json
                           },
"admin_set_product_status":
{ Args: { "p_expected_version": number,"p_id": string,"p_status": Database["public"]['Enums']["content_status"] }; Returns: Json
                           },
"admin_set_role":
{ Args: { "p_role": string,"p_user": string }; Returns: Json
                           },
"attach_provider_order":
{ Args: { "p_order": string,"p_provider_order": string }; Returns: string
                           },
"cancel_cod_order":
{ Args: { "p_actor": string,"p_order": string,"p_reason": string }; Returns: Json
                           },
"cancel_unpaid_order":
{ Args: { "p_actor": string,"p_order": string,"p_reason": string }; Returns: Json
                           },
"cart_quote":
{ Args: { "p_user": string }; Returns: Json
                           },
"compute_shipping":
{ Args: { "p_subtotal": number }; Returns: number
                           },
"create_order_from_cart":
{ Args: { "p_address": Json,"p_email": string,"p_idem": string,"p_note": string,"p_payment_method"?: string,"p_user": string }; Returns: Json
                           },
"expire_unpaid_orders":
{ Args: { "p_minutes": number }; Returns: number
                           },
"find_verified_user_by_phone":
{ Args: { "p_phone_e164": string }; Returns: {
              "email": string,"email_confirmed": boolean,"phone": string,"user_id": string
            }[]
                           },
"get_product_review_summary":
{ Args: { "p_product_id": string }; Returns: Json
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_admin_user":
{ Args: { "p_user": string }; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff_user":
{ Args: { "p_user": string }; Returns: boolean
                           },
"is_verified_customer":
{ Args: { "p_uid": string }; Returns: boolean
                           },
"list_published_product_reviews":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_product_id": string }; Returns: Json
                           },
"mark_order_paid":
{ Args: { "p_amount": number,"p_method": string,"p_provider_order": string,"p_provider_payment": string,"p_sig_verified": boolean }; Returns: Json
                           },
"mark_payment_failed":
{ Args: { "p_code": string,"p_desc": string,"p_provider_order": string,"p_provider_payment": string }; Returns: Json
                           },
"merge_guest_into_user":
{ Args: { "p_guest": string,"p_user": string }; Returns: Json
                           },
"purge_stale_refund_placeholders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_cod_collection":
{ Args: { "p_actor": string,"p_amount": number,"p_note"?: string,"p_order": string }; Returns: Json
                           },
"record_cod_refund":
{ Args: { "p_actor": string,"p_amount": number,"p_order": string,"p_order_item"?: string,"p_reason": string,"p_restock"?: boolean }; Returns: Json
                           },
"record_refund":
{ Args: { "p_actor": string,"p_amount": number,"p_order": string,"p_order_item"?: string,"p_placeholder"?: string,"p_provider_refund": string,"p_reason": string,"p_restock": boolean,"p_status": string }; Returns: Json
                           },
"record_webhook_refund":
{ Args: { "p_amount": number,"p_order": string,"p_provider_refund": string,"p_reason": string,"p_restock": boolean,"p_status": string }; Returns: Json
                           },
"release_refund":
{ Args: { "p_row": string }; Returns: undefined
                           },
"request_return_exchange":
{ Args: { "p_actor": string,"p_note"?: string,"p_order": string,"p_order_item": string,"p_type": string }; Returns: Json
                           },
"reserve_refund":
{ Args: { "p_actor": string,"p_amount": number,"p_order": string,"p_order_item"?: string,"p_reason": string }; Returns: Json
                           },
"set_cart_item":
{ Args: { "p_add"?: boolean,"p_qty": number,"p_variant": string }; Returns: number
                           },
"update_order_status":
{ Args: { "p_actor": string,"p_carrier": string,"p_note": string,"p_order": string,"p_to": Database["public"]['Enums']["order_status"],"p_tracking": string,"p_version": number }; Returns: Json
                           },
"update_return_exchange_status":
{ Args: { "p_actor": string,"p_note"?: string,"p_order": string,"p_order_item": string,"p_status": string }; Returns: Json
                           },
"valid_sections":
{ Args: { "s": Json }; Returns: boolean
                           }
          }
          Enums: {
            "app_role": "admin"|"staff","collection_kind": "category"|"collection","content_status": "draft"|"published"|"archived","gender_t": "men"|"women"|"unisex","order_payment_status": "unpaid"|"paid"|"failed"|"refunded"|"partially_refunded","order_status": "pending_payment"|"paid"|"processing"|"shipped"|"delivered"|"cancelled"|"placed"|"confirmed","payment_state": "created"|"authorized"|"captured"|"failed","review_status": "pending"|"published"|"hidden"|"rejected","setting_status": "unconfirmed"|"from_prototype"|"confirmed"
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
            "app_role": ["admin", "staff"],"collection_kind": ["category", "collection"],"content_status": ["draft", "published", "archived"],"gender_t": ["men", "women", "unisex"],"order_payment_status": ["unpaid", "paid", "failed", "refunded", "partially_refunded"],"order_status": ["pending_payment", "paid", "processing", "shipped", "delivered", "cancelled", "placed", "confirmed"],"payment_state": ["created", "authorized", "captured", "failed"],"review_status": ["pending", "published", "hidden", "rejected"],"setting_status": ["unconfirmed", "from_prototype", "confirmed"]
          }
        }
} as const
