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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      allocation_rule_unit_shares: {
        Row: {
          allocation_rule_id: string
          coefficient: number | null
          created_at: string
          fixed_amount_share: number | null
          id: string
          legacy_id: string | null
          percentage_share: number | null
          portfolio_id: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocation_rule_id: string
          coefficient?: number | null
          created_at?: string
          fixed_amount_share?: number | null
          id?: string
          legacy_id?: string | null
          percentage_share?: number | null
          portfolio_id: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          allocation_rule_id?: string
          coefficient?: number | null
          created_at?: string
          fixed_amount_share?: number | null
          id?: string
          legacy_id?: string | null
          percentage_share?: number | null
          portfolio_id?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "allocation_rule_unit_shares_allocation_rule_id_fkey"
            columns: ["allocation_rule_id"]
            isOneToOne: false
            referencedRelation: "allocation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allocation_rule_unit_shares_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allocation_rule_unit_shares_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      allocation_rules: {
        Row: {
          apply_only_to_occupied_units: boolean
          created_at: string
          id: string
          include_unavailable_units: boolean
          legacy_id: string | null
          method: string
          millieme_allocation_mode: string
          name: string
          notes: string
          portfolio_id: string
          property_id: string
          share_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apply_only_to_occupied_units?: boolean
          created_at?: string
          id?: string
          include_unavailable_units?: boolean
          legacy_id?: string | null
          method?: string
          millieme_allocation_mode?: string
          name?: string
          notes?: string
          portfolio_id: string
          property_id: string
          share_key?: string | null
          updated_at?: string
        }
        Update: {
          apply_only_to_occupied_units?: boolean
          created_at?: string
          id?: string
          include_unavailable_units?: boolean
          legacy_id?: string | null
          method?: string
          millieme_allocation_mode?: string
          name?: string
          notes?: string
          portfolio_id?: string
          property_id?: string
          share_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "allocation_rules_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allocation_rules_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_values: {
        Row: {
          acquired: string | null
          currency: string
          effective_date: string
          equity: number | null
          id: string
          notary: number
          portfolio_id: string
          property_id: string
          purchase: number | null
          registration: number
          renovation: number
          unit_id: string | null
          valuation: number
        }
        ComputedFields: never
        Insert: {
          acquired?: string | null
          currency: string
          effective_date: string
          equity?: number | null
          id?: string
          notary?: number
          portfolio_id: string
          property_id: string
          purchase?: number | null
          registration?: number
          renovation?: number
          unit_id?: string | null
          valuation: number
        }
        Update: {
          acquired?: string | null
          currency?: string
          effective_date?: string
          equity?: number | null
          id?: string
          notary?: number
          portfolio_id?: string
          property_id?: string
          purchase?: number | null
          registration?: number
          renovation?: number
          unit_id?: string | null
          valuation?: number
        }
        Relationships: [
          {
            foreignKeyName: "asset_values_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_values_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_values_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_receipt_identifications: {
        Row: {
          identified_at: string
          identified_by: string
          lease_id: string | null
          portfolio_id: string
          prior_property_id: string | null
          property_id: string | null
          receipt_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          identified_at?: string
          identified_by: string
          lease_id?: string | null
          portfolio_id: string
          prior_property_id?: string | null
          property_id?: string | null
          receipt_id: string
          tenant_id: string
        }
        Update: {
          identified_at?: string
          identified_by?: string
          lease_id?: string | null
          portfolio_id?: string
          prior_property_id?: string | null
          property_id?: string | null
          receipt_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_receipt_identifications_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_receipt_identifications_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: true
            referencedRelation: "cash_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_receipts: {
        Row: {
          amount_received: number
          booking_date: string | null
          created_at: string
          currency_code: string
          end_to_end_reference: string | null
          id: string
          import_batch_id: string | null
          lease_id: string | null
          legacy_id: string | null
          notes: string
          payer_bic: string | null
          payer_iban: string | null
          payer_name: string | null
          payment_date: string
          portfolio_id: string
          property_id: string | null
          raw_bank_transaction_id: string | null
          reference: string | null
          remittance_information: string | null
          source_type: string
          status: string
          tenant_id: string | null
          unit_id: string | null
          unmatched_amount: number
          updated_at: string
          value_date: string | null
        }
        ComputedFields: never
        Insert: {
          amount_received?: number
          booking_date?: string | null
          created_at?: string
          currency_code?: string
          end_to_end_reference?: string | null
          id?: string
          import_batch_id?: string | null
          lease_id?: string | null
          legacy_id?: string | null
          notes?: string
          payer_bic?: string | null
          payer_iban?: string | null
          payer_name?: string | null
          payment_date: string
          portfolio_id: string
          property_id?: string | null
          raw_bank_transaction_id?: string | null
          reference?: string | null
          remittance_information?: string | null
          source_type?: string
          status?: string
          tenant_id?: string | null
          unit_id?: string | null
          unmatched_amount?: number
          updated_at?: string
          value_date?: string | null
        }
        Update: {
          amount_received?: number
          booking_date?: string | null
          created_at?: string
          currency_code?: string
          end_to_end_reference?: string | null
          id?: string
          import_batch_id?: string | null
          lease_id?: string | null
          legacy_id?: string | null
          notes?: string
          payer_bic?: string | null
          payer_iban?: string | null
          payer_name?: string | null
          payment_date?: string
          portfolio_id?: string
          property_id?: string | null
          raw_bank_transaction_id?: string | null
          reference?: string | null
          remittance_information?: string | null
          source_type?: string
          status?: string
          tenant_id?: string | null
          unit_id?: string | null
          unmatched_amount?: number
          updated_at?: string
          value_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_receipts_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_receipts_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_receipts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_receipts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_receipts_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_credit_applications: {
        Row: {
          amount: number
          applied_at: string
          charge_id: string
          credit_id: string
          portfolio_id: string
          reconciliation_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          applied_at?: string
          charge_id: string
          credit_id: string
          portfolio_id: string
          reconciliation_id: string
        }
        Update: {
          amount?: number
          applied_at?: string
          charge_id?: string
          credit_id?: string
          portfolio_id?: string
          reconciliation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_credit_applications_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "receivable_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_credit_applications_credit_id_fkey"
            columns: ["credit_id"]
            isOneToOne: false
            referencedRelation: "receivable_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_credit_applications_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_credit_applications_reconciliation_id_fkey"
            columns: ["reconciliation_id"]
            isOneToOne: false
            referencedRelation: "charges_reconciliations"
            referencedColumns: ["id"]
          },
        ]
      }
      charges_reconciliations: {
        Row: {
          actual_recoverable: number
          created_at: string
          delta: number
          id: string
          lease_id: string
          notes: string
          period_end: string
          period_start: string
          portfolio_id: string
          provisions_billed: number | null
          provisions_collected: number
          receivable_item_id: string | null
          resolution: string
          service_coverage: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_recoverable?: number
          created_at?: string
          delta?: number
          id?: string
          lease_id: string
          notes?: string
          period_end: string
          period_start: string
          portfolio_id: string
          provisions_billed?: number | null
          provisions_collected?: number
          receivable_item_id?: string | null
          resolution: string
          service_coverage?: boolean
          updated_at?: string
        }
        Update: {
          actual_recoverable?: number
          created_at?: string
          delta?: number
          id?: string
          lease_id?: string
          notes?: string
          period_end?: string
          period_start?: string
          portfolio_id?: string
          provisions_billed?: number | null
          provisions_collected?: number
          receivable_item_id?: string | null
          resolution?: string
          service_coverage?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "charges_reconciliations_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_reconciliations_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_reconciliations_receivable_item_id_fkey"
            columns: ["receivable_item_id"]
            isOneToOne: false
            referencedRelation: "receivable_items"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_allocation_results: {
        Row: {
          allocated_amount: number
          cost_entry_id: string
          created_at: string
          id: string
          legacy_id: string | null
          owner_burden_amount: number
          period_end: string | null
          period_start: string | null
          portfolio_id: string
          property_id: string
          recoverable_amount: number
          recovery_type: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_amount?: number
          cost_entry_id: string
          created_at?: string
          id?: string
          legacy_id?: string | null
          owner_burden_amount?: number
          period_end?: string | null
          period_start?: string | null
          portfolio_id: string
          property_id: string
          recoverable_amount?: number
          recovery_type?: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          allocated_amount?: number
          cost_entry_id?: string
          created_at?: string
          id?: string
          legacy_id?: string | null
          owner_burden_amount?: number
          period_end?: string | null
          period_start?: string | null
          portfolio_id?: string
          property_id?: string
          recoverable_amount?: number
          recovery_type?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_allocation_results_cost_entry_id_fkey"
            columns: ["cost_entry_id"]
            isOneToOne: false
            referencedRelation: "cost_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_allocation_results_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_allocation_results_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_allocation_results_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_results_entry_property_fk"
            columns: ["cost_entry_id", "property_id"]
            isOneToOne: false
            referencedRelation: "cost_entries"
            referencedColumns: ["id", "property_id"]
          },
          {
            foreignKeyName: "cost_results_unit_property_fk"
            columns: ["unit_id", "property_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id", "property_id"]
          },
        ]
      }
      cost_cash_payments: {
        Row: {
          actor: string
          amount: number
          cost_entry_id: string
          created_at: string
          currency: string
          due_on: string
          id: string
          paid_on: string
          portfolio_id: string
          property_id: string
          property_only_amount: number | null
          reversed_by: string | null
          reversed_on: string | null
          unit_amounts: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor?: string
          amount: number
          cost_entry_id: string
          created_at?: string
          currency: string
          due_on: string
          id: string
          paid_on: string
          portfolio_id: string
          property_id: string
          property_only_amount?: number | null
          reversed_by?: string | null
          reversed_on?: string | null
          unit_amounts: NonNullable<Json>
        }
        Update: {
          actor?: string
          amount?: number
          cost_entry_id?: string
          created_at?: string
          currency?: string
          due_on?: string
          id?: string
          paid_on?: string
          portfolio_id?: string
          property_id?: string
          property_only_amount?: number | null
          reversed_by?: string | null
          reversed_on?: string | null
          unit_amounts?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "cost_cash_payments_cost_entry_id_fkey"
            columns: ["cost_entry_id"]
            isOneToOne: false
            referencedRelation: "cost_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_cash_payments_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_cash_payments_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_categories: {
        Row: {
          code: string
          created_at: string
          description: string
          id: string
          is_active: boolean
          legacy_id: string | null
          name: string
          nature: string
          portfolio_id: string
          recognition_mode_default: string
          recovery_type_default: string
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code?: string
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          legacy_id?: string | null
          name?: string
          nature?: string
          portfolio_id: string
          recognition_mode_default?: string
          recovery_type_default?: string
          scope?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          legacy_id?: string | null
          name?: string
          nature?: string
          portfolio_id?: string
          recognition_mode_default?: string
          recovery_type_default?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_categories_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_entries: {
        Row: {
          allocation_rule_id: string | null
          amortization_end_date: string | null
          amortization_start_date: string | null
          amount: number
          category_id: string
          created_at: string
          currency_code: string
          description: string
          end_date: string | null
          frequency: string
          id: string
          invoice_reference: string
          is_tax: boolean
          label: string
          legacy_id: string | null
          notes: string
          owner_basis: Json | null
          portfolio_id: string
          property_id: string
          recognition_mode: string
          recoverable_percentage: number | null
          recovery_type: string
          start_date: string
          status: string
          unit_id: string | null
          updated_at: string
          vendor_name: string
          cost_owner_split: Record<string, unknown> | null
          cost_saved_unit_cents: Json | null
        }
        ComputedFields: "cost_owner_split" | "cost_saved_unit_cents"
        Insert: {
          allocation_rule_id?: string | null
          amortization_end_date?: string | null
          amortization_start_date?: string | null
          amount?: number
          category_id: string
          created_at?: string
          currency_code?: string
          description?: string
          end_date?: string | null
          frequency?: string
          id?: string
          invoice_reference?: string
          is_tax?: boolean
          label?: string
          legacy_id?: string | null
          notes?: string
          owner_basis?: Json | null
          portfolio_id: string
          property_id: string
          recognition_mode?: string
          recoverable_percentage?: number | null
          recovery_type?: string
          start_date: string
          status?: string
          unit_id?: string | null
          updated_at?: string
          vendor_name?: string
        }
        Update: {
          allocation_rule_id?: string | null
          amortization_end_date?: string | null
          amortization_start_date?: string | null
          amount?: number
          category_id?: string
          created_at?: string
          currency_code?: string
          description?: string
          end_date?: string | null
          frequency?: string
          id?: string
          invoice_reference?: string
          is_tax?: boolean
          label?: string
          legacy_id?: string | null
          notes?: string
          owner_basis?: Json | null
          portfolio_id?: string
          property_id?: string
          recognition_mode?: string
          recoverable_percentage?: number | null
          recovery_type?: string
          start_date?: string
          status?: string
          unit_id?: string | null
          updated_at?: string
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_entries_allocation_rule_id_fkey"
            columns: ["allocation_rule_id"]
            isOneToOne: false
            referencedRelation: "allocation_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_entries_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "cost_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_entries_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_entries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_entries_rule_property_fk"
            columns: ["allocation_rule_id", "property_id"]
            isOneToOne: false
            referencedRelation: "allocation_rules"
            referencedColumns: ["id", "property_id"]
          },
          {
            foreignKeyName: "cost_entries_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_entries_unit_property_fk"
            columns: ["unit_id", "property_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id", "property_id"]
          },
        ]
      }
      guarantees: {
        Row: {
          created_at: string
          expected_amount: number
          id: string
          lease_id: string
          legacy_id: string | null
          notes: string
          portfolio_id: string
          received_amount: number
          received_date: string | null
          release_date: string | null
          retention_amount: number | null
          status: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expected_amount?: number
          id?: string
          lease_id: string
          legacy_id?: string | null
          notes?: string
          portfolio_id: string
          received_amount?: number
          received_date?: string | null
          release_date?: string | null
          retention_amount?: number | null
          status?: string
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expected_amount?: number
          id?: string
          lease_id?: string
          legacy_id?: string | null
          notes?: string
          portfolio_id?: string
          received_amount?: number
          received_date?: string | null
          release_date?: string | null
          retention_amount?: number | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guarantees_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guarantees_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lease_amendment_changes: {
        Row: {
          amendment_id: string
          change_type: string
          created_at: string
          field_name: string
          id: string
          legacy_id: string | null
          metadata: Json | null
          new_value: Json | null
          old_value: Json | null
          portfolio_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amendment_id: string
          change_type?: string
          created_at?: string
          field_name: string
          id?: string
          legacy_id?: string | null
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          portfolio_id: string
          updated_at?: string
        }
        Update: {
          amendment_id?: string
          change_type?: string
          created_at?: string
          field_name?: string
          id?: string
          legacy_id?: string | null
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          portfolio_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lease_amendment_changes_amendment_id_fkey"
            columns: ["amendment_id"]
            isOneToOne: false
            referencedRelation: "lease_amendments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_amendment_changes_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lease_amendments: {
        Row: {
          amendment_number: number
          created_at: string
          effective_date: string
          id: string
          lease_id: string
          legacy_id: string | null
          notes: string
          portfolio_id: string
          reason: string
          signed_date: string | null
          status: string
          supersedes_amendment_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amendment_number?: number
          created_at?: string
          effective_date: string
          id?: string
          lease_id: string
          legacy_id?: string | null
          notes?: string
          portfolio_id: string
          reason?: string
          signed_date?: string | null
          status?: string
          supersedes_amendment_id?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          amendment_number?: number
          created_at?: string
          effective_date?: string
          id?: string
          lease_id?: string
          legacy_id?: string | null
          notes?: string
          portfolio_id?: string
          reason?: string
          signed_date?: string | null
          status?: string
          supersedes_amendment_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lease_amendments_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_amendments_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_amendments_supersedes_amendment_id_fkey"
            columns: ["supersedes_amendment_id"]
            isOneToOne: false
            referencedRelation: "lease_amendments"
            referencedColumns: ["id"]
          },
        ]
      }
      lease_document_file_deletions: {
        Row: {
          attempts: number
          created_at: string
          document_id: string
          id: string
          last_error: string | null
          lease_id: string
          portfolio_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          document_id: string
          id?: string
          last_error?: string | null
          lease_id: string
          portfolio_id: string
          storage_path: string
        }
        Update: {
          attempts?: number
          created_at?: string
          document_id?: string
          id?: string
          last_error?: string | null
          lease_id?: string
          portfolio_id?: string
          storage_path?: string
        }
        Relationships: []
      }
      lease_document_types: {
        Row: {
          created_at: string
          id: string
          label: string
          portfolio_id: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          portfolio_id: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          portfolio_id?: string
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lease_document_types_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lease_documents: {
        Row: {
          created_at: string
          document_date: string
          document_type: string
          id: string
          lease_id: string
          mime_type: string | null
          notes: string | null
          original_filename: string
          portfolio_id: string
          signed_date: string | null
          size_bytes: number | null
          status: string | null
          storage_path: string
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_date: string
          document_type?: string
          id?: string
          lease_id: string
          mime_type?: string | null
          notes?: string | null
          original_filename: string
          portfolio_id: string
          signed_date?: string | null
          size_bytes?: number | null
          status?: string | null
          storage_path: string
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          document_date?: string
          document_type?: string
          id?: string
          lease_id?: string
          mime_type?: string | null
          notes?: string | null
          original_filename?: string
          portfolio_id?: string
          signed_date?: string | null
          size_bytes?: number | null
          status?: string | null
          storage_path?: string
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lease_documents_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_documents_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lease_status_changes: {
        Row: {
          changed_at: string
          changed_by: string | null
          created_at: string
          from_stage: string | null
          id: string
          lease_id: string
          notes: string | null
          portfolio_id: string
          reason: string | null
          to_stage: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          lease_id: string
          notes?: string | null
          portfolio_id: string
          reason?: string | null
          to_stage: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          lease_id?: string
          notes?: string | null
          portfolio_id?: string
          reason?: string | null
          to_stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "lease_status_changes_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_status_changes_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lease_unit_assignments: {
        Row: {
          charges_share: number | null
          created_at: string
          end_date: string | null
          id: string
          lease_id: string
          legacy_id: string | null
          notes: string
          portfolio_id: string
          rent_share: number | null
          start_date: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          charges_share?: number | null
          created_at?: string
          end_date?: string | null
          id?: string
          lease_id: string
          legacy_id?: string | null
          notes?: string
          portfolio_id: string
          rent_share?: number | null
          start_date: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          charges_share?: number | null
          created_at?: string
          end_date?: string | null
          id?: string
          lease_id?: string
          legacy_id?: string | null
          notes?: string
          portfolio_id?: string
          rent_share?: number | null
          start_date?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lease_unit_assignments_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_unit_assignments_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lease_unit_assignments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      leases: {
        Row: {
          advance_allocation_duration_months: number | null
          advance_allocation_method: string | null
          advance_allocation_start_date: string | null
          advance_applied_to: string | null
          advance_cycle_lead_days: number | null
          advance_payment_amount: number | null
          advance_payment_date: string | null
          billing_tenant_id: string | null
          charges_billing_mode: string
          created_at: string
          deposit_or_guarantee_amount: number | null
          due_day_of_month: number
          end_date: string | null
          end_reason: string | null
          fixed_monthly_reduction_amount: number | null
          has_advance_payment: boolean
          id: string
          indexation_base_date: string | null
          indexation_base_index: number | null
          indexation_cap_percent: number | null
          indexation_current_index: number | null
          indexation_enabled: boolean
          indexation_frequency: string
          indexation_notes: string
          indexation_rounding_mode: string
          intended_move_out_date: string | null
          key_handover_count: number
          key_return_count: number
          keys: NonNullable<Json>
          lease_reference: string
          legacy_id: string | null
          lifecycle_stage: string
          monthly_charges: number
          monthly_rent: number
          move_in_actual_date: string | null
          move_in_checklist: NonNullable<Json>
          move_in_meter_reading: string | null
          move_in_scheduled_date: string | null
          move_in_water_meter_reading: string | null
          move_out_actual_date: string | null
          move_out_checklist: NonNullable<Json>
          move_out_meter_reading: string | null
          move_out_notes: string
          move_out_scheduled_date: string | null
          move_out_water_meter_reading: string | null
          notes: string
          notice_date: string | null
          notice_given: boolean
          notice_period_text: string
          payer_accounts: NonNullable<Json>
          portfolio_id: string
          pre_notice_end_date: string | null
          pre_notice_open_ended: boolean | null
          pricing_mode: string | null
          property_id: string
          rent_formula: number
          return_notes: string
          return_status: string | null
          signed_date: string | null
          start_date: string
          tenant_ids: NonNullable<Json>
          termination_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advance_allocation_duration_months?: number | null
          advance_allocation_method?: string | null
          advance_allocation_start_date?: string | null
          advance_applied_to?: string | null
          advance_cycle_lead_days?: number | null
          advance_payment_amount?: number | null
          advance_payment_date?: string | null
          billing_tenant_id?: string | null
          charges_billing_mode?: string
          created_at?: string
          deposit_or_guarantee_amount?: number | null
          due_day_of_month?: number
          end_date?: string | null
          end_reason?: string | null
          fixed_monthly_reduction_amount?: number | null
          has_advance_payment?: boolean
          id?: string
          indexation_base_date?: string | null
          indexation_base_index?: number | null
          indexation_cap_percent?: number | null
          indexation_current_index?: number | null
          indexation_enabled?: boolean
          indexation_frequency?: string
          indexation_notes?: string
          indexation_rounding_mode?: string
          intended_move_out_date?: string | null
          key_handover_count?: number
          key_return_count?: number
          keys?: NonNullable<Json>
          lease_reference?: string
          legacy_id?: string | null
          lifecycle_stage?: string
          monthly_charges?: number
          monthly_rent?: number
          move_in_actual_date?: string | null
          move_in_checklist?: NonNullable<Json>
          move_in_meter_reading?: string | null
          move_in_scheduled_date?: string | null
          move_in_water_meter_reading?: string | null
          move_out_actual_date?: string | null
          move_out_checklist?: NonNullable<Json>
          move_out_meter_reading?: string | null
          move_out_notes?: string
          move_out_scheduled_date?: string | null
          move_out_water_meter_reading?: string | null
          notes?: string
          notice_date?: string | null
          notice_given?: boolean
          notice_period_text?: string
          payer_accounts?: NonNullable<Json>
          portfolio_id: string
          pre_notice_end_date?: string | null
          pre_notice_open_ended?: boolean | null
          pricing_mode?: string | null
          property_id: string
          rent_formula?: number
          return_notes?: string
          return_status?: string | null
          signed_date?: string | null
          start_date: string
          tenant_ids?: NonNullable<Json>
          termination_reason?: string | null
          updated_at?: string
        }
        Update: {
          advance_allocation_duration_months?: number | null
          advance_allocation_method?: string | null
          advance_allocation_start_date?: string | null
          advance_applied_to?: string | null
          advance_cycle_lead_days?: number | null
          advance_payment_amount?: number | null
          advance_payment_date?: string | null
          billing_tenant_id?: string | null
          charges_billing_mode?: string
          created_at?: string
          deposit_or_guarantee_amount?: number | null
          due_day_of_month?: number
          end_date?: string | null
          end_reason?: string | null
          fixed_monthly_reduction_amount?: number | null
          has_advance_payment?: boolean
          id?: string
          indexation_base_date?: string | null
          indexation_base_index?: number | null
          indexation_cap_percent?: number | null
          indexation_current_index?: number | null
          indexation_enabled?: boolean
          indexation_frequency?: string
          indexation_notes?: string
          indexation_rounding_mode?: string
          intended_move_out_date?: string | null
          key_handover_count?: number
          key_return_count?: number
          keys?: NonNullable<Json>
          lease_reference?: string
          legacy_id?: string | null
          lifecycle_stage?: string
          monthly_charges?: number
          monthly_rent?: number
          move_in_actual_date?: string | null
          move_in_checklist?: NonNullable<Json>
          move_in_meter_reading?: string | null
          move_in_scheduled_date?: string | null
          move_in_water_meter_reading?: string | null
          move_out_actual_date?: string | null
          move_out_checklist?: NonNullable<Json>
          move_out_meter_reading?: string | null
          move_out_notes?: string
          move_out_scheduled_date?: string | null
          move_out_water_meter_reading?: string | null
          notes?: string
          notice_date?: string | null
          notice_given?: boolean
          notice_period_text?: string
          payer_accounts?: NonNullable<Json>
          portfolio_id?: string
          pre_notice_end_date?: string | null
          pre_notice_open_ended?: boolean | null
          pricing_mode?: string | null
          property_id?: string
          rent_formula?: number
          return_notes?: string
          return_status?: string | null
          signed_date?: string | null
          start_date?: string
          tenant_ids?: NonNullable<Json>
          termination_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leases_billing_tenant_id_fkey"
            columns: ["billing_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leases_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leases_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_allocations: {
        Row: {
          effective_date: string
          loan_id: string
          portfolio_id: string
          property_id: string
          unit_id: string | null
          weight: number
        }
        ComputedFields: never
        Insert: {
          effective_date: string
          loan_id: string
          portfolio_id: string
          property_id: string
          unit_id?: string | null
          weight: number
        }
        Update: {
          effective_date?: string
          loan_id?: string
          portfolio_id?: string
          property_id?: string
          unit_id?: string | null
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "loan_allocations_portfolio_id_loan_id_fkey"
            columns: ["portfolio_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["portfolio_id", "id"]
          },
          {
            foreignKeyName: "loan_allocations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_allocations_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_events: {
        Row: {
          actor: string
          commitments_checked: boolean | null
          created_at: string
          details: NonNullable<Json>
          effective_date: string
          kind: string
          loan_id: string
          portfolio_id: string
          revision: number
          loan_revision_matches: boolean | null
        }
        ComputedFields: "loan_revision_matches"
        Insert: {
          actor?: string
          commitments_checked?: boolean | null
          created_at?: string
          details: NonNullable<Json>
          effective_date: string
          kind: string
          loan_id: string
          portfolio_id: string
          revision: number
        }
        Update: {
          actor?: string
          commitments_checked?: boolean | null
          created_at?: string
          details?: NonNullable<Json>
          effective_date?: string
          kind?: string
          loan_id?: string
          portfolio_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "loan_events_portfolio_id_loan_id_fkey"
            columns: ["portfolio_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["portfolio_id", "id"]
          },
        ]
      }
      loan_installments: {
        Row: {
          due_date: string
          fees: number
          insurance: number
          interest: number
          loan_id: string
          portfolio_id: string
          principal: number
        }
        ComputedFields: never
        Insert: {
          due_date: string
          fees: number
          insurance: number
          interest: number
          loan_id: string
          portfolio_id: string
          principal: number
        }
        Update: {
          due_date?: string
          fees?: number
          insurance?: number
          interest?: number
          loan_id?: string
          portfolio_id?: string
          principal?: number
        }
        Relationships: [
          {
            foreignKeyName: "loan_installments_portfolio_id_loan_id_fkey"
            columns: ["portfolio_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["portfolio_id", "id"]
          },
        ]
      }
      loan_payments: {
        Row: {
          due_date: string
          fees: number
          id: string
          insurance: number
          interest: number
          loan_id: string
          paid_on: string
          portfolio_id: string
          principal: number
          reversed_on: string | null
        }
        ComputedFields: never
        Insert: {
          due_date: string
          fees: number
          id: string
          insurance: number
          interest: number
          loan_id: string
          paid_on: string
          portfolio_id: string
          principal: number
          reversed_on?: string | null
        }
        Update: {
          due_date?: string
          fees?: number
          id?: string
          insurance?: number
          interest?: number
          loan_id?: string
          paid_on?: string
          portfolio_id?: string
          principal?: number
          reversed_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loan_payments_portfolio_id_loan_id_due_date_fkey"
            columns: ["portfolio_id", "loan_id", "due_date"]
            isOneToOne: false
            referencedRelation: "loan_installments"
            referencedColumns: ["portfolio_id", "loan_id", "due_date"]
          },
        ]
      }
      loans: {
        Row: {
          currency: string
          id: string
          label: string
          lender: string
          portfolio_id: string
          reference: string
          revision: number
          status: string
          terms: NonNullable<Json>
          tracking: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          currency: string
          id: string
          label: string
          lender: string
          portfolio_id: string
          reference: string
          revision?: number
          status: string
          terms: NonNullable<Json>
          tracking: string
          updated_at?: string
        }
        Update: {
          currency?: string
          id?: string
          label?: string
          lender?: string
          portfolio_id?: string
          reference?: string
          revision?: number
          status?: string
          terms?: NonNullable<Json>
          tracking?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loans_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_tickets: {
        Row: {
          assigned_vendor_id: string | null
          category: string
          completed_date: string | null
          created_at: string
          created_date: string
          description: string
          id: string
          internal_notes: string
          legacy_id: string | null
          portfolio_id: string
          priority: string
          property_id: string | null
          resident_visible_notes: string
          scheduled_date: string | null
          status: string
          tenant_id: string | null
          title: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_vendor_id?: string | null
          category?: string
          completed_date?: string | null
          created_at?: string
          created_date?: string
          description?: string
          id?: string
          internal_notes?: string
          legacy_id?: string | null
          portfolio_id: string
          priority?: string
          property_id?: string | null
          resident_visible_notes?: string
          scheduled_date?: string | null
          status?: string
          tenant_id?: string | null
          title?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          assigned_vendor_id?: string | null
          category?: string
          completed_date?: string | null
          created_at?: string
          created_date?: string
          description?: string
          id?: string
          internal_notes?: string
          legacy_id?: string | null
          portfolio_id?: string
          priority?: string
          property_id?: string | null
          resident_visible_notes?: string
          scheduled_date?: string | null
          status?: string
          tenant_id?: string | null
          title?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_tickets_assigned_vendor_id_fkey"
            columns: ["assigned_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_tickets_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_tickets_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_tickets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_tickets_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          portfolio_id: string
          role: Database["public"]["Enums"]["portfolio_role"]
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          portfolio_id: string
          role?: Database["public"]["Enums"]["portfolio_role"]
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          portfolio_id?: string
          role?: Database["public"]["Enums"]["portfolio_role"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_invitations_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolio_members: {
        Row: {
          id: string
          joined_at: string
          portfolio_id: string
          role: Database["public"]["Enums"]["portfolio_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          portfolio_id: string
          role?: Database["public"]["Enums"]["portfolio_role"]
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          portfolio_id?: string
          role?: Database["public"]["Enums"]["portfolio_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portfolio_members_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      portfolios: {
        Row: {
          created_at: string
          created_by: string | null
          default_currency: string
          default_locale: string
          id: string
          name: string
          receivable_lead_days: number
          show_occupancy_operations: boolean
          slug: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          default_currency?: string
          default_locale?: string
          id?: string
          name: string
          receivable_lead_days?: number
          show_occupancy_operations?: boolean
          slug?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          default_currency?: string
          default_locale?: string
          id?: string
          name?: string
          receivable_lead_days?: number
          show_occupancy_operations?: boolean
          slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          default_portfolio_id: string | null
          first_name: string | null
          id: string
          last_name: string | null
          locale: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          default_portfolio_id?: string | null
          first_name?: string | null
          id: string
          last_name?: string | null
          locale?: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          default_portfolio_id?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          locale?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      properties: {
        Row: {
          address1: string
          address2: string
          city: string
          country_code: string
          created_at: string
          currency_code: string
          description: string
          id: string
          is_partially_owned: boolean
          legacy_id: string | null
          locale: string
          measurement_system: string
          millieme_base: number
          millieme_keys: string[]
          name: string
          owner_name: string
          portfolio_id: string
          postal_code: string
          property_type: string
          reference_code: string
          region_or_state: string
          status: string
          time_zone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address1?: string
          address2?: string
          city?: string
          country_code?: string
          created_at?: string
          currency_code?: string
          description?: string
          id?: string
          is_partially_owned?: boolean
          legacy_id?: string | null
          locale?: string
          measurement_system?: string
          millieme_base?: number
          millieme_keys?: string[]
          name: string
          owner_name?: string
          portfolio_id: string
          postal_code?: string
          property_type?: string
          reference_code?: string
          region_or_state?: string
          status?: string
          time_zone: string
          updated_at?: string
        }
        Update: {
          address1?: string
          address2?: string
          city?: string
          country_code?: string
          created_at?: string
          currency_code?: string
          description?: string
          id?: string
          is_partially_owned?: boolean
          legacy_id?: string | null
          locale?: string
          measurement_system?: string
          millieme_base?: number
          millieme_keys?: string[]
          name?: string
          owner_name?: string
          portfolio_id?: string
          postal_code?: string
          property_type?: string
          reference_code?: string
          region_or_state?: string
          status?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "properties_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      property_owner_links: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          portfolio_id: string
          property_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          portfolio_id: string
          property_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          portfolio_id?: string
          property_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_owner_links_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "property_owners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_owner_links_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_owner_links_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_owners: {
        Row: {
          created_at: string
          id: string
          name: string
          portfolio_id: string
          type: Database["public"]["Enums"]["property_owner_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          portfolio_id: string
          type?: Database["public"]["Enums"]["property_owner_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          portfolio_id?: string
          type?: Database["public"]["Enums"]["property_owner_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_owners_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_allocations: {
        Row: {
          allocated_amount: number
          allocation_date: string
          allocation_type: string
          cash_receipt_id: string
          created_at: string
          id: string
          legacy_id: string | null
          notes: string
          portfolio_id: string
          receivable_item_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_amount?: number
          allocation_date: string
          allocation_type?: string
          cash_receipt_id: string
          created_at?: string
          id?: string
          legacy_id?: string | null
          notes?: string
          portfolio_id: string
          receivable_item_id: string
          updated_at?: string
        }
        Update: {
          allocated_amount?: number
          allocation_date?: string
          allocation_type?: string
          cash_receipt_id?: string
          created_at?: string
          id?: string
          legacy_id?: string | null
          notes?: string
          portfolio_id?: string
          receivable_item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipt_allocations_cash_receipt_id_fkey"
            columns: ["cash_receipt_id"]
            isOneToOne: false
            referencedRelation: "cash_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipt_allocations_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipt_allocations_receivable_item_id_fkey"
            columns: ["receivable_item_id"]
            isOneToOne: false
            referencedRelation: "receivable_items"
            referencedColumns: ["id"]
          },
        ]
      }
      receivable_items: {
        Row: {
          allocated_amount: number
          created_at: string
          credited_amount: number
          currency_code: string
          cycle_end_date: string | null
          cycle_index: number | null
          due_date: string
          expected_amount: number
          id: string
          item_type: string
          label: string
          lease_id: string | null
          legacy_id: string | null
          notes: string
          origin: string
          outstanding_amount: number
          period_month: string | null
          portfolio_id: string
          priority: number
          property_id: string | null
          status: string
          tenant_id: string | null
          unit_id: string | null
          updated_at: string
          charge_service_period: unknown
        }
        ComputedFields: "charge_service_period"
        Insert: {
          allocated_amount?: number
          created_at?: string
          credited_amount?: number
          currency_code?: string
          cycle_end_date?: string | null
          cycle_index?: number | null
          due_date: string
          expected_amount?: number
          id?: string
          item_type?: string
          label?: string
          lease_id?: string | null
          legacy_id?: string | null
          notes?: string
          origin?: string
          outstanding_amount?: number
          period_month?: string | null
          portfolio_id: string
          priority?: number
          property_id?: string | null
          status?: string
          tenant_id?: string | null
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          allocated_amount?: number
          created_at?: string
          credited_amount?: number
          currency_code?: string
          cycle_end_date?: string | null
          cycle_index?: number | null
          due_date?: string
          expected_amount?: number
          id?: string
          item_type?: string
          label?: string
          lease_id?: string | null
          legacy_id?: string | null
          notes?: string
          origin?: string
          outstanding_amount?: number
          period_month?: string | null
          portfolio_id?: string
          priority?: number
          property_id?: string | null
          status?: string
          tenant_id?: string | null
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivable_items_lease_id_fkey"
            columns: ["lease_id"]
            isOneToOne: false
            referencedRelation: "leases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_items_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivable_items_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_job_health: {
        Row: {
          job_name: string
          last_succeeded_at: string
        }
        ComputedFields: never
        Insert: {
          job_name: string
          last_succeeded_at: string
        }
        Update: {
          job_name?: string
          last_succeeded_at?: string
        }
        Relationships: []
      }
      tenants: {
        Row: {
          company_name: string | null
          contact_first_name: string | null
          contact_last_name: string | null
          contact_role: string | null
          created_at: string
          current_address: string | null
          date_of_birth: string | null
          email: string
          first_name: string
          id: string
          identification_number: string | null
          kind: string
          last_name: string
          legacy_id: string | null
          legal_form: string | null
          notes: string
          phone: string
          portfolio_id: string
          registration_number: string | null
          status: string
          updated_at: string
          vat_number: string | null
        }
        ComputedFields: never
        Insert: {
          company_name?: string | null
          contact_first_name?: string | null
          contact_last_name?: string | null
          contact_role?: string | null
          created_at?: string
          current_address?: string | null
          date_of_birth?: string | null
          email?: string
          first_name?: string
          id?: string
          identification_number?: string | null
          kind?: string
          last_name?: string
          legacy_id?: string | null
          legal_form?: string | null
          notes?: string
          phone?: string
          portfolio_id: string
          registration_number?: string | null
          status?: string
          updated_at?: string
          vat_number?: string | null
        }
        Update: {
          company_name?: string | null
          contact_first_name?: string | null
          contact_last_name?: string | null
          contact_role?: string | null
          created_at?: string
          current_address?: string | null
          date_of_birth?: string | null
          email?: string
          first_name?: string
          id?: string
          identification_number?: string | null
          kind?: string
          last_name?: string
          legacy_id?: string | null
          legal_form?: string | null
          notes?: string
          phone?: string
          portfolio_id?: string
          registration_number?: string | null
          status?: string
          updated_at?: string
          vat_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenants_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          available_from: string | null
          base_charges: number | null
          base_rent: number | null
          bathrooms: number
          bedrooms: number
          created_at: string
          current_status: string
          description: string | null
          floor: number | null
          furnished: boolean
          id: string
          legacy_id: string | null
          millieme_base: number
          millieme_shares: NonNullable<Json>
          notes: string
          portfolio_id: string
          property_id: string
          rent_tiers: NonNullable<Json>
          surface_area: number | null
          unit_code: string
          unit_label: string
          unit_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available_from?: string | null
          base_charges?: number | null
          base_rent?: number | null
          bathrooms?: number
          bedrooms?: number
          created_at?: string
          current_status?: string
          description?: string | null
          floor?: number | null
          furnished?: boolean
          id?: string
          legacy_id?: string | null
          millieme_base?: number
          millieme_shares?: NonNullable<Json>
          notes?: string
          portfolio_id: string
          property_id: string
          rent_tiers?: NonNullable<Json>
          surface_area?: number | null
          unit_code?: string
          unit_label?: string
          unit_type?: string
          updated_at?: string
        }
        Update: {
          available_from?: string | null
          base_charges?: number | null
          base_rent?: number | null
          bathrooms?: number
          bedrooms?: number
          created_at?: string
          current_status?: string
          description?: string | null
          floor?: number | null
          furnished?: boolean
          id?: string
          legacy_id?: string | null
          millieme_base?: number
          millieme_shares?: NonNullable<Json>
          notes?: string
          portfolio_id?: string
          property_id?: string
          rent_tiers?: NonNullable<Json>
          surface_area?: number | null
          unit_code?: string
          unit_label?: string
          unit_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "units_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          address: string
          contact_name: string
          created_at: string
          email: string
          id: string
          legacy_id: string | null
          notes: string
          phone: string
          portfolio_id: string
          status: string
          trade_category: string
          updated_at: string
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          contact_name?: string
          created_at?: string
          email?: string
          id?: string
          legacy_id?: string | null
          notes?: string
          phone?: string
          portfolio_id: string
          status?: string
          trade_category?: string
          updated_at?: string
          vendor_name?: string
        }
        Update: {
          address?: string
          contact_name?: string
          created_at?: string
          email?: string
          id?: string
          legacy_id?: string | null
          notes?: string
          phone?: string
          portfolio_id?: string
          status?: string
          trade_category?: string
          updated_at?: string
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendors_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_portfolio_invitation: { Args: { _token: string }; Returns: string }
      activate_amendment_segment: {
        Args: {
          p_amendments: Json
          p_assignments: Json
          p_expected_lease_updated_at: string
          p_lease: Json
          p_new_receivables: Json
          p_removed_receivables: Json
          p_target_amendment_id: string
          p_tenants: Json
        }
        Returns: Json
      }
      activate_amendment_with_schedule: {
        Args: {
          p_amendments: Json
          p_assignments: Json
          p_expected_lease_updated_at: string
          p_lease: Json
          p_new_receivables: Json
          p_removed_receivables: Json
          p_target_amendment_id: string
          p_tenants: Json
        }
        Returns: Json
      }
      advance_due_lease_lifecycle: {
        Args: { p_business_date: string }
        Returns: {
          leases_advanced: number
          tenants_updated: number
        }[]
      }
      advance_due_lease_lifecycle_for_zone: {
        Args: { p_business_date: string; p_time_zone: string }
        Returns: {
          leases_advanced: number
          tenants_updated: number
        }[]
      }
      apply_charge_credits: {
        Args: { p_lease: string; p_portfolio: string }
        Returns: undefined
      }
      apply_due_lease_schedule: {
        Args: {
          p_business_date: string
          p_expected_updated_at: string
          p_lease_id: string
          p_portfolio_id: string
          p_rows: Json
        }
        Returns: Json
      }
      apply_initial_contract_lease_transition: {
        Args: {
          p_is_signed: boolean
          p_keep_lease_signed: boolean
          p_lease_id: string
          p_signed_date: string
          p_was_signed: boolean
        }
        Returns: Json
      }
      apply_lease_assignment_edit: {
        Args: {
          p_assignments: Json
          p_expected_assignments: Json
          p_expected_receivables: Json
          p_expected_updated_at: string
          p_lease: Json
          p_new_receivables: Json
          p_removed_receivables: Json
          p_schedule_from: string
          p_tenants: Json
        }
        Returns: Json
      }
      apply_lease_closure: {
        Args: {
          p_expected_updated_at: string
          p_free_units?: boolean
          p_lease: Json
          p_notes?: string
          p_reason?: string
          p_vacancy_date: string
        }
        Returns: Json
      }
      asset_value_history: { Args: { p_portfolio: string }; Returns: Json }
      can_delete_lease_document_file: {
        Args: { p_storage_path: string }
        Returns: boolean
      }
      capture_cost_owner_basis: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["cost_entries"]["Row"],
            Database["public"]["Tables"]["cost_entries"]["ComputedFields"]
          >
          historical: boolean
        }
        Returns: Json
      }
      change_amendment_status: {
        Args: {
          p_amendment_id: string
          p_expected_updated_at: string
          p_portfolio_id: string
          p_status: string
        }
        Returns: Json
      }
      change_contract_document_status: {
        Args: {
          p_document_id: string
          p_expected_updated_at: string
          p_keep_lease_signed?: boolean
          p_portfolio_id: string
          p_signed_date: string
          p_status: string
        }
        Returns: Json
      }
      change_loan: {
        Args: {
          p_id: string
          p_input: Json
          p_portfolio: string
          p_revision: number
        }
        Returns: number
      }
      charge_service_amount: {
        Args: { amount: number; period: unknown; service: unknown }
        Returns: number
      }
      charge_service_period: {
        Args: {
          b: Omit<
            Database["public"]["Tables"]["receivable_items"]["Row"],
            Database["public"]["Tables"]["receivable_items"]["ComputedFields"]
          >
        }
        Returns: unknown
      }
      charge_settlement_sources: {
        Args: {
          currency: string
          l: Omit<
            Database["public"]["Tables"]["leases"]["Row"],
            Database["public"]["Tables"]["leases"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      check_unit_cross_lease_overlap: {
        Args: { p_unit_id: string }
        Returns: undefined
      }
      client_activate_amendment_with_schedule: {
        Args: {
          p_amendments: Json
          p_assignments: Json
          p_expected_lease_updated_at: string
          p_lease: Json
          p_new_receivables: Json
          p_removed_receivables: Json
          p_target_amendment_id: string
          p_tenants: Json
        }
        Returns: Json
      }
      client_close_lease_atomically: {
        Args: {
          p_expected_updated_at: string
          p_free_units?: boolean
          p_lease: Json
          p_notes?: string
          p_reason?: string
          p_vacancy_date: string
        }
        Returns: Json
      }
      client_create_charges_reconciliation: {
        Args: { p_receivable?: Json; p_reconciliation: Json }
        Returns: Json
      }
      client_create_lease_with_schedule: {
        Args: {
          p_assignments: Json
          p_lease: Json
          p_receivables: Json
          p_tenants: Json
        }
        Returns: Json
      }
      client_delete_charges_reconciliation: {
        Args: {
          p_expected_updated_at: string
          p_id: string
          p_portfolio_id: string
        }
        Returns: Json
      }
      client_save_allocation_rule_with_shares: {
        Args: { p_expected_updated_at?: string; p_rule: Json; p_shares: Json }
        Returns: Json
      }
      client_save_amendment_with_changes: {
        Args: {
          p_amendment: Json
          p_changes: Json
          p_expected_updated_at?: string
        }
        Returns: Json
      }
      client_save_cost_entry_with_allocations: {
        Args: {
          p_allocations: Json
          p_entry: Json
          p_expected_updated_at?: string
        }
        Returns: Json
      }
      client_save_lease_metadata: {
        Args: {
          p_expected_updated_at: string
          p_lease: Json
          p_status_notes?: string
          p_status_reason?: string
          p_tenants: Json
        }
        Returns: Json
      }
      client_save_lease_with_assignments: {
        Args: {
          p_assignments: Json
          p_expected_assignments: Json
          p_expected_receivables: Json
          p_expected_updated_at: string
          p_lease: Json
          p_new_receivables: Json
          p_removed_receivables: Json
          p_schedule_from: string
          p_tenants: Json
        }
        Returns: Json
      }
      client_save_receipt_allocations: {
        Args: {
          p_allocations: Json
          p_expected_receipt_updated_at?: string
          p_receipt: Json
          p_receivables: Json
        }
        Returns: Json
      }
      close_lease_atomically: {
        Args: {
          p_expected_updated_at: string
          p_free_units?: boolean
          p_lease: Json
          p_notes?: string
          p_reason?: string
          p_vacancy_date: string
        }
        Returns: Json
      }
      cost_cash_history: { Args: { p_portfolio: string }; Returns: Json }
      cost_owner_split: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["cost_entries"]["Row"],
            Database["public"]["Tables"]["cost_entries"]["ComputedFields"]
          >
        }
        Returns: Record<string, unknown>
      }
      cost_saved_unit_cents: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["cost_entries"]["Row"],
            Database["public"]["Tables"]["cost_entries"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      create_charges_reconciliation: {
        Args: { p_receivable?: Json; p_reconciliation: Json }
        Returns: Json
      }
      create_contract_document: { Args: { p_document: Json }; Returns: Json }
      create_lease_with_schedule: {
        Args: {
          p_assignments: Json
          p_lease: Json
          p_receivables: Json
          p_tenants: Json
        }
        Returns: Json
      }
      delete_charges_reconciliation: {
        Args: {
          p_expected_updated_at: string
          p_id: string
          p_portfolio_id: string
        }
        Returns: Json
      }
      delete_contract_document: {
        Args: {
          p_document_id: string
          p_expected_updated_at: string
          p_keep_lease_signed?: boolean
          p_portfolio_id: string
        }
        Returns: Json
      }
      delete_draft_amendment: {
        Args: {
          p_amendment_id: string
          p_expected_updated_at: string
          p_portfolio_id: string
        }
        Returns: Json
      }
      delete_duplicate_lease_receivables: {
        Args: { p_items: Json; p_portfolio_id: string }
        Returns: Json
      }
      delete_lease_atomically: {
        Args: {
          p_expected_updated_at: string
          p_lease_id: string
          p_portfolio_id: string
        }
        Returns: Json
      }
      finalize_lease_service: {
        Args: {
          p_catchup?: string[]
          p_import: boolean
          p_lease: Omit<
            Database["public"]["Tables"]["leases"]["Row"],
            Database["public"]["Tables"]["leases"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      get_portfolio_invitation: {
        Args: { _token: string }
        Returns: {
          accepted_at: string
          email: string
          expires_at: string
          id: string
          portfolio_id: string
          portfolio_name: string
          role: Database["public"]["Enums"]["portfolio_role"]
        }[]
      }
      has_portfolio_role: {
        Args: {
          _portfolio_id: string
          _roles: Database["public"]["Enums"]["portfolio_role"][]
          _user_id: string
        }
        Returns: boolean
      }
      has_portfolio_role_for_lease_upload: {
        Args: { p_path: string }
        Returns: boolean
      }
      insert_due_lease_receivables: {
        Args: { p_portfolio_id: string; p_rows: Json }
        Returns: number
      }
      is_portfolio_member: {
        Args: { _portfolio_id: string; _user_id: string }
        Returns: boolean
      }
      lease_formula_anchor: {
        Args: { p_as_of: string; p_lease: string }
        Returns: string
      }
      lease_service_start: {
        Args: { p_due: string; p_end: string; p_lease: string }
        Returns: string
      }
      list_portfolio_members_for_management: {
        Args: { _portfolio_id: string }
        Returns: {
          email: string
          id: string
          joined_at: string
          role: Database["public"]["Enums"]["portfolio_role"]
          user_id: string
        }[]
      }
      loan_file_allowed: {
        Args: { path: string; writing: boolean }
        Returns: boolean
      }
      loan_ledger: { Args: { p_portfolio: string }; Returns: Json }
      loan_revision_matches: {
        Args: {
          e: Omit<
            Database["public"]["Tables"]["loan_events"]["Row"],
            Database["public"]["Tables"]["loan_events"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      matches_lease_billing_cycle: {
        Args: {
          p_anchor: string
          p_cycle_end: string
          p_due: string
          p_end: string
          p_months: number
        }
        Returns: boolean
      }
      portfolio_deletion: {
        Args: { p_confirm_name?: string; p_portfolio: string }
        Returns: string
      }
      post_cost_payment: {
        Args: {
          p_amount: number
          p_date: string
          p_due: string
          p_entry: string
          p_id: string
          p_portfolio: string
          p_reverse: boolean
        }
        Returns: string
      }
      record_loan_payment: {
        Args: {
          p_date: string
          p_id: string
          p_lines: Json
          p_portfolio: string
          p_reverse: boolean
          p_revision: number
        }
        Returns: number
      }
      save_allocation_rule_with_shares: {
        Args: { p_expected_updated_at?: string; p_rule: Json; p_shares: Json }
        Returns: Json
      }
      save_amendment_with_changes: {
        Args: {
          p_amendment: Json
          p_changes: Json
          p_expected_updated_at?: string
        }
        Returns: Json
      }
      save_asset_value: {
        Args: { p_input: Json; p_portfolio: string }
        Returns: string
      }
      save_cost_entry_with_allocations: {
        Args: {
          p_allocations: Json
          p_entry: Json
          p_expected_updated_at?: string
        }
        Returns: Json
      }
      save_lease_with_assignments: {
        Args: {
          p_assignments: Json
          p_expected_assignments: Json
          p_expected_receivables: Json
          p_expected_updated_at: string
          p_lease: Json
          p_new_receivables: Json
          p_removed_receivables: Json
          p_schedule_from: string
          p_tenants: Json
        }
        Returns: Json
      }
      save_lease_with_tenant_statuses: {
        Args: {
          p_expected_updated_at: string
          p_lease: Json
          p_status_notes?: string
          p_status_reason?: string
          p_tenants: Json
        }
        Returns: Json
      }
      save_loan: {
        Args: {
          p_id: string
          p_input: Json
          p_portfolio: string
          p_revision: number
        }
        Returns: number
      }
      save_property_with_owners: {
        Args: {
          p_expected_links: Json
          p_expected_updated_at: string
          p_owner_ids: string[]
          p_property: Json
        }
        Returns: Json
      }
      save_receipt_allocations: {
        Args: {
          p_allocations: Json
          p_expected_receipt_updated_at?: string
          p_receipt: Json
          p_receivables: Json
        }
        Returns: Json
      }
      set_property_owner_links: {
        Args: {
          p_desired_owner_ids: string[]
          p_expected_links: Json
          p_property_id: string
        }
        Returns: Json
      }
      validate_receipt_cent_payload: {
        Args: { p_allocations: Json; p_receipt: Json; p_receivables: Json }
        Returns: undefined
      }
    }
    Enums: {
      portfolio_role: "owner" | "admin" | "editor" | "viewer"
      property_owner_type: "individual" | "corporation"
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
      portfolio_role: ["owner", "admin", "editor", "viewer"],
      property_owner_type: ["individual", "corporation"],
    },
  },
} as const
