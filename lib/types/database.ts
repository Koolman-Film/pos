export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  pos: {
    Tables: {
      activity_log: {
        Row: {
          action: string
          actor: string | null
          actor_name: string
          at: string
          changes: Json
          doc_ref: string
          entity: string
          id: number
          record_id: string
          shop_id: string | null
          tx: number
        }
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string
          at?: string
          changes?: Json
          doc_ref?: string
          entity: string
          id?: never
          record_id?: string
          shop_id?: string | null
          tx?: number
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string
          at?: string
          changes?: Json
          doc_ref?: string
          entity?: string
          id?: never
          record_id?: string
          shop_id?: string | null
          tx?: number
        }
        Relationships: []
      }
      alert_acknowledgements: {
        Row: {
          acked_at: string
          acked_keys: string[]
          acked_on: string
          user_id: string
        }
        Insert: {
          acked_at?: string
          acked_keys?: string[]
          acked_on: string
          user_id?: string
        }
        Update: {
          acked_at?: string
          acked_keys?: string[]
          acked_on?: string
          user_id?: string
        }
        Relationships: []
      }
      app_users: {
        Row: {
          active: boolean
          email: string
          id: string
          name: string
          role_id: string
          sees_all_shops: boolean
        }
        Insert: {
          active?: boolean
          email: string
          id: string
          name: string
          role_id: string
          sees_all_shops?: boolean
        }
        Update: {
          active?: boolean
          email?: string
          id?: string
          name?: string
          role_id?: string
          sees_all_shops?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "app_users_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      car_models: {
        Row: {
          brand: string
          car_type: string
          id: number
          model: string
        }
        Insert: {
          brand: string
          car_type: string
          id?: never
          model: string
        }
        Update: {
          brand?: string
          car_type?: string
          id?: never
          model?: string
        }
        Relationships: []
      }
      commission_rule_teams: {
        Row: {
          commission_rule_id: number
          team_member: string
        }
        Insert: {
          commission_rule_id: number
          team_member: string
        }
        Update: {
          commission_rule_id?: number
          team_member?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_rule_teams_commission_rule_id_fkey"
            columns: ["commission_rule_id"]
            isOneToOne: false
            referencedRelation: "commission_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_rules: {
        Row: {
          active: boolean
          category: string
          id: number
          name: string
          shop_id: string | null
          type: string
          value: number
        }
        Insert: {
          active?: boolean
          category: string
          id?: never
          name: string
          shop_id?: string | null
          type: string
          value: number
        }
        Update: {
          active?: boolean
          category?: string
          id?: never
          name?: string
          shop_id?: string | null
          type?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "commission_rules_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      corporate_buyers: {
        Row: {
          address: string
          id: number
          name: string
          tax_id: string
        }
        Insert: {
          address?: string
          id?: never
          name: string
          tax_id?: string
        }
        Update: {
          address?: string
          id?: never
          name?: string
          tax_id?: string
        }
        Relationships: []
      }
      expense_attachments: {
        Row: {
          expense_id: number
          file_name: string
          id: number
          mime_type: string
          size_bytes: number
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          expense_id: number
          file_name: string
          id?: never
          mime_type?: string
          size_bytes?: number
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          expense_id?: number
          file_name?: string
          id?: never
          mime_type?: string
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expense_attachments_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          expense_kind: string
          stock_doc_no: string | null
          amount: number
          category: string
          description: string
          doc_no: string | null
          due_at: string | null
          id: number
          paid_at: string | null
          shop_id: string
          source: string
          status: string
        }
        Insert: {
          expense_kind?: string
          stock_doc_no?: string | null
          amount: number
          category: string
          description: string
          doc_no?: string | null
          due_at?: string | null
          id?: never
          paid_at?: string | null
          shop_id: string
          source: string
          status: string
        }
        Update: {
          expense_kind?: string
          stock_doc_no?: string | null
          amount?: number
          category?: string
          description?: string
          doc_no?: string | null
          due_at?: string | null
          id?: never
          paid_at?: string | null
          shop_id?: string
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      film_price_matrix: {
        Row: {
          shop_id: string | null
          car_type: string
          category: string
          id: number
          position: string
          price: number
          product: string
        }
        Insert: {
          shop_id?: string | null
          car_type: string
          category: string
          id?: never
          position: string
          price: number
          product: string
        }
        Update: {
          shop_id?: string | null
          car_type?: string
          category?: string
          id?: never
          position?: string
          price?: number
          product?: string
        }
        Relationships: []
      }
      insurance_claims: {
        Row: {
          delivered_at: string | null
          delivered_time: string
          received_at: string | null
          received_time: string
          big_used: number
          claimed_at: string
          created_at: string
          created_by: string | null
          detail: string
          id: number
          policy_id: number
          service_visit_id: number | null
          small_used: number
          technician: string
        }
        Insert: {
          delivered_at?: string | null
          delivered_time?: string
          received_at?: string | null
          received_time?: string
          big_used?: number
          claimed_at?: string
          created_at?: string
          created_by?: string | null
          detail?: string
          id?: never
          policy_id: number
          service_visit_id?: number | null
          small_used?: number
          technician?: string
        }
        Update: {
          delivered_at?: string | null
          delivered_time?: string
          received_at?: string | null
          received_time?: string
          big_used?: number
          claimed_at?: string
          created_at?: string
          created_by?: string | null
          detail?: string
          id?: never
          policy_id?: number
          service_visit_id?: number | null
          small_used?: number
          technician?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_claims_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "insurance_policies"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_plans: {
        Row: {
          active: boolean
          big_pieces: number
          id: number
          months: number
          name: string
          price: number
          shop_id: string | null
          small_pieces: number
          sort_order: number
          terms: string
        }
        Insert: {
          active?: boolean
          big_pieces?: number
          id?: never
          months?: number
          name: string
          price?: number
          shop_id?: string | null
          small_pieces?: number
          sort_order?: number
          terms?: string
        }
        Update: {
          active?: boolean
          big_pieces?: number
          id?: never
          months?: number
          name?: string
          price?: number
          shop_id?: string | null
          small_pieces?: number
          sort_order?: number
          terms?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_plans_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      insurance_policies: {
        Row: {
          big_pieces: number
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: number
          notes: string
          paid_amount: number
          paid_at: string | null
          paid_attachments: string[]
          paid_method: string
          plan_name: string
          plate: string
          price: number
          small_pieces: number
          sold_at: string
          starts_at: string | null
          terms: string
          ticket_id: string
        }
        Insert: {
          big_pieces?: number
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: never
          notes?: string
          paid_amount?: number
          paid_at?: string | null
          paid_attachments?: string[]
          paid_method?: string
          plan_name?: string
          plate?: string
          price?: number
          small_pieces?: number
          sold_at?: string
          starts_at?: string | null
          terms?: string
          ticket_id: string
        }
        Update: {
          big_pieces?: number
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: never
          notes?: string
          paid_amount?: number
          paid_at?: string | null
          paid_attachments?: string[]
          paid_method?: string
          plan_name?: string
          plate?: string
          price?: number
          small_pieces?: number
          sold_at?: string
          starts_at?: string | null
          terms?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_policies_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      money_accounts: {
        Row: {
          account_no: string
          active: boolean
          created_at: string
          id: number
          kind: string
          match_names: string[]
          name: string
          opened_at: string
          owner: string
          owner_set_at: string
          opening_balance: number
          shop_id: string
          sort_order: number
        }
        Insert: {
          account_no?: string
          active?: boolean
          created_at?: string
          id?: never
          kind?: string
          match_names?: string[]
          name: string
          opened_at?: string
          owner?: string
          owner_set_at?: string
          opening_balance?: number
          shop_id: string
          sort_order?: number
        }
        Update: {
          account_no?: string
          active?: boolean
          created_at?: string
          id?: never
          kind?: string
          match_names?: string[]
          name?: string
          opened_at?: string
          owner?: string
          owner_set_at?: string
          opening_balance?: number
          shop_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "money_accounts_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      money_reconciliations: {
        Row: {
          account_id: number
          counted_at: string
          counted_balance: number
          created_at: string
          created_by: string | null
          id: number
          note: string
          system_balance: number
        }
        Insert: {
          account_id: number
          counted_at?: string
          counted_balance: number
          created_at?: string
          created_by?: string | null
          id?: never
          note?: string
          system_balance: number
        }
        Update: {
          account_id?: number
          counted_at?: string
          counted_balance?: number
          created_at?: string
          created_by?: string | null
          id?: never
          note?: string
          system_balance?: number
        }
        Relationships: [
          {
            foreignKeyName: "money_reconciliations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_reconciliations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      money_transfers: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          from_account_id: number | null
          id: number
          moved_at: string
          note: string
          shop_id: string
          to_account_id: number | null
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          from_account_id?: number | null
          id?: never
          moved_at?: string
          note?: string
          shop_id: string
          to_account_id?: number | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          from_account_id?: number | null
          id?: never
          moved_at?: string
          note?: string
          shop_id?: string
          to_account_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "money_transfers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_transfers_from_account_id_fkey"
            columns: ["from_account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_transfers_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "money_transfers_to_account_id_fkey"
            columns: ["to_account_id"]
            isOneToOne: false
            referencedRelation: "money_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      option_lists: {
        Row: {
          id: number
          list_key: string
          group_name: string
          shop_id: string | null
          sort_order: number
          value: string
        }
        Insert: {
          id?: never
          list_key: string
          group_name?: string
          shop_id?: string | null
          sort_order?: number
          value: string
        }
        Update: {
          id?: never
          list_key?: string
          group_name?: string
          shop_id?: string | null
          sort_order?: number
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "option_lists_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      order_adjustments: {
        Row: {
          adjusted_at: string
          approved_at: string | null
          approved_by: string | null
          reject_note: string
          status: string
          uid: string
          amount: number
          id: number
          order_id: string
          reason: string
        }
        Insert: {
          adjusted_at: string
          approved_at?: string | null
          approved_by?: string | null
          reject_note?: string
          status?: string
          uid?: string
          amount: number
          id?: never
          order_id: string
          reason?: string
        }
        Update: {
          adjusted_at?: string
          approved_at?: string | null
          approved_by?: string | null
          reject_note?: string
          status?: string
          uid?: string
          amount?: number
          id?: never
          order_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_adjustments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_deliveries: {
        Row: {
          attachments: string[]
          created_at: string
          created_by: string | null
          delivered_at: string
          id: number
          note: string
          order_id: string
          stock_deducted_at: string | null
          uid: string
        }
        Insert: {
          attachments?: string[]
          created_at?: string
          created_by?: string | null
          delivered_at: string
          id?: never
          note?: string
          order_id: string
          stock_deducted_at?: string | null
          uid?: string
        }
        Update: {
          attachments?: string[]
          created_at?: string
          created_by?: string | null
          delivered_at?: string
          id?: never
          note?: string
          order_id?: string
          stock_deducted_at?: string | null
          uid?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_deliveries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_delivery_items: {
        Row: {
          delivery_id: number
          id: number
          item_name: string
          item_uid: string
          qty: number
        }
        Insert: {
          delivery_id: number
          id?: never
          item_name?: string
          item_uid?: string
          qty: number
        }
        Update: {
          delivery_id?: number
          id?: never
          item_name?: string
          item_uid?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_delivery_items_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "order_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      order_installments: {
        Row: {
          amount: number
          due_at: string
          id: number
          note: string
          order_id: string
          seq: number
          uid: string
        }
        Insert: {
          amount?: number
          due_at: string
          id?: never
          note?: string
          order_id: string
          seq?: number
          uid?: string
        }
        Update: {
          amount?: number
          due_at?: string
          id?: never
          note?: string
          order_id?: string
          seq?: number
          uid?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_installments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: number
          list_price: number
          name: string
          order_id: string
          qty: number
          reason: string
          requested_price: number
          uid: string
        }
        Insert: {
          id?: never
          list_price: number
          name: string
          order_id: string
          qty: number
          reason?: string
          requested_price: number
          uid?: string
        }
        Update: {
          id?: never
          list_price?: number
          name?: string
          order_id?: string
          qty?: number
          reason?: string
          requested_price?: number
          uid?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_payments: {
        Row: {
          attachments: string[]
          installment_uid: string
          is_cheque: boolean
          bounce_note: string
          bounced_at: string | null
          cheque_bank: string
          cheque_date: string | null
          cheque_no: string
          cleared_at: string | null
          cleared_by: string | null
          reported_at: string | null
          reported_by: string | null
          status: string
          uid: string
          amount: number
          id: number
          method: string
          order_id: string
          paid_at: string
        }
        Insert: {
          attachments?: string[]
          installment_uid?: string
          is_cheque?: boolean
          bounce_note?: string
          bounced_at?: string | null
          cheque_bank?: string
          cheque_date?: string | null
          cheque_no?: string
          cleared_at?: string | null
          cleared_by?: string | null
          reported_at?: string | null
          reported_by?: string | null
          status?: string
          uid?: string
          amount: number
          id?: never
          method: string
          order_id: string
          paid_at: string
        }
        Update: {
          attachments?: string[]
          installment_uid?: string
          is_cheque?: boolean
          bounce_note?: string
          bounced_at?: string | null
          cheque_bank?: string
          cheque_date?: string | null
          cheque_no?: string
          cleared_at?: string | null
          cleared_by?: string | null
          reported_at?: string | null
          reported_by?: string | null
          status?: string
          uid?: string
          amount?: number
          id?: never
          method?: string
          order_id?: string
          paid_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_returns: {
        Row: {
          returned_at: string
          received_at: string | null
          received_by: string | null
          stock_returned_at: string | null
          uid: string
          id: number
          item_uid: string
          item_name: string
          order_id: string
          qty: number
          reason: string
        }
        Insert: {
          returned_at?: string
          received_at?: string | null
          received_by?: string | null
          stock_returned_at?: string | null
          uid?: string
          id?: never
          item_uid?: string
          item_name: string
          order_id: string
          qty: number
          reason?: string
        }
        Update: {
          returned_at?: string
          received_at?: string | null
          received_by?: string | null
          stock_returned_at?: string | null
          uid?: string
          id?: never
          item_uid?: string
          item_name?: string
          order_id?: string
          qty?: number
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_returns_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          customer_note: string
          pay_to_account_id: number | null
          created_by: string | null
          sales_by: string
          note: string
          delivery_note: string
          delivery_attachments: string[]
          stock_deducted_at: string | null
          price_decided_at: string | null
          price_decided_by: string | null
          price_decision: string
          delivered_at: string | null
          due_at: string | null
          created_at: string
          customer_id: number | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          shop_id: string
          status: string
        }
        Insert: {
          customer_note?: string
          pay_to_account_id?: number | null
          created_by?: string | null
          sales_by?: string
          note?: string
          delivery_note?: string
          delivery_attachments?: string[]
          stock_deducted_at?: string | null
          price_decided_at?: string | null
          price_decided_by?: string | null
          price_decision?: string
          delivered_at?: string | null
          due_at?: string | null
          created_at?: string
          customer_id?: number | null
          deleted_at?: string | null
          deleted_by?: string | null
          id: string
          shop_id: string
          status: string
        }
        Update: {
          customer_note?: string
          pay_to_account_id?: number | null
          created_by?: string | null
          sales_by?: string
          note?: string
          delivery_note?: string
          delivery_attachments?: string[]
          stock_deducted_at?: string | null
          price_decided_at?: string | null
          price_decided_by?: string | null
          price_decision?: string
          delivered_at?: string | null
          due_at?: string | null
          created_at?: string
          customer_id?: number | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          shop_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "wholesale_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_status_fkey"
            columns: ["status"]
            isOneToOne: false
            referencedRelation: "ws_statuses"
            referencedColumns: ["key"]
          },
        ]
      }
      petty_cash: {
        Row: {
          money_transfer_id: number | null
          transfer_skipped_at: string | null
          transfer_skipped_by: string | null
          amount: number
          entry_at: string
          id: number
          note: string
          shop_id: string
          type: string
        }
        Insert: {
          money_transfer_id?: number | null
          transfer_skipped_at?: string | null
          transfer_skipped_by?: string | null
          amount: number
          entry_at: string
          id?: never
          note?: string
          shop_id: string
          type: string
        }
        Update: {
          money_transfer_id?: number | null
          transfer_skipped_at?: string | null
          transfer_skipped_by?: string | null
          amount?: number
          entry_at?: string
          id?: never
          note?: string
          shop_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "petty_cash_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      price_matrix: {
        Row: {
          car_type: string
          id: number
          price: number
          product: string
        }
        Insert: {
          car_type: string
          id?: never
          price: number
          product: string
        }
        Update: {
          car_type?: string
          id?: never
          price?: number
          product?: string
        }
        Relationships: []
      }
      retail_customers: {
        Row: {
          id: number
          name: string
          phone: string
        }
        Insert: {
          id?: never
          name: string
          phone?: string
        }
        Update: {
          id?: never
          name?: string
          phone?: string
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          allowed: boolean
          permission_key: string
          permission_type: Database["pos"]["Enums"]["permission_type"]
          role_id: string
        }
        Insert: {
          allowed?: boolean
          permission_key: string
          permission_type: Database["pos"]["Enums"]["permission_type"]
          role_id: string
        }
        Update: {
          allowed?: boolean
          permission_key?: string
          permission_type?: Database["pos"]["Enums"]["permission_type"]
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          icon: string
          id: string
          name: string
        }
        Insert: {
          icon?: string
          id: string
          name: string
        }
        Update: {
          icon?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      shop_notices: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          ends_on: string | null
          id: number
          shop_id: string | null
          starts_on: string
          title: string
          updated_at: string
          urgent: boolean
        }
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          id?: number
          shop_id?: string | null
          starts_on?: string
          title: string
          updated_at?: string
          urgent?: boolean
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          id?: number
          shop_id?: string | null
          starts_on?: string
          title?: string
          updated_at?: string
          urgent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "shop_notices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_notices_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_info: {
        Row: {
          vat_registered: boolean
          address: string
          company_name: string
          payment_channels: string[]
          phone: string
          shop_id: string
          tax_id: string
        }
        Insert: {
          vat_registered?: boolean
          address?: string
          company_name?: string
          payment_channels?: string[]
          phone?: string
          shop_id: string
          tax_id?: string
        }
        Update: {
          vat_registered?: boolean
          address?: string
          company_name?: string
          payment_channels?: string[]
          phone?: string
          shop_id?: string
          tax_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_info_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: true
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      service_visits: {
        Row: {
          checks: Json
          created_at: string
          created_by: string | null
          customer_waits: boolean | null
          delivered_at: string | null
          delivered_time: string
          film_product: string
          id: number
          kind: string
          notes: string
          overall_ok: boolean | null
          plate: string
          qc_by: string
          received_at: string | null
          received_time: string
          sales_by: string
          technicians: Json
          ticket_id: string
          visit_no: number
        }
        Insert: {
          checks?: Json
          created_at?: string
          created_by?: string | null
          customer_waits?: boolean | null
          delivered_at?: string | null
          delivered_time?: string
          film_product?: string
          id?: never
          kind?: string
          notes?: string
          overall_ok?: boolean | null
          plate?: string
          qc_by?: string
          received_at?: string | null
          received_time?: string
          sales_by?: string
          technicians?: Json
          ticket_id: string
          visit_no: number
        }
        Update: {
          checks?: Json
          created_at?: string
          created_by?: string | null
          customer_waits?: boolean | null
          delivered_at?: string | null
          delivered_time?: string
          film_product?: string
          id?: never
          kind?: string
          notes?: string
          overall_ok?: boolean | null
          plate?: string
          qc_by?: string
          received_at?: string | null
          received_time?: string
          sales_by?: string
          technicians?: Json
          ticket_id?: string
          visit_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_visits_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_people: {
        Row: {
          user_id: string | null
          active: boolean
          created_at: string
          id: number
          name: string
          phone: string
          shop_id: string
          sort_order: number
        }
        Insert: {
          user_id?: string | null
          active?: boolean
          created_at?: string
          id?: never
          name: string
          phone?: string
          shop_id: string
          sort_order?: number
        }
        Update: {
          user_id?: string | null
          active?: boolean
          created_at?: string
          id?: never
          name?: string
          phone?: string
          shop_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_people_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      service_visit_points: {
        Row: {
          detail: string
          id: number
          note: string
          position: string
          seq: number
          visit_id: number
        }
        Insert: {
          detail?: string
          id?: never
          note?: string
          position?: string
          seq: number
          visit_id: number
        }
        Update: {
          detail?: string
          id?: never
          note?: string
          position?: string
          seq?: number
          visit_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_visit_points_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "service_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      shops: {
        Row: {
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          id: string
          name: string
          sort_order?: number
        }
        Update: {
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      statuses: {
        Row: {
          bg: string
          dot: string
          key: string
          short: string
          sort_order: number
          text_color: string
        }
        Insert: {
          bg: string
          dot: string
          key: string
          short: string
          sort_order?: number
          text_color: string
        }
        Update: {
          bg?: string
          dot?: string
          key?: string
          short?: string
          sort_order?: number
          text_color?: string
        }
        Relationships: []
      }
      stock: {
        Row: {
          category: string
          cost: number
          id: number
          min_qty: number
          name: string
          qty: number
          sell_price: number
          service_count: number
          shop_id: string
          short_name: string
          sku: string
          unit_label: string
          unit_size: number
        }
        Insert: {
          category: string
          cost?: number
          id?: never
          min_qty?: number
          name: string
          qty?: number
          sell_price?: number
          service_count?: number
          shop_id: string
          short_name?: string
          sku: string
          unit_label?: string
          unit_size?: number
        }
        Update: {
          category?: string
          cost?: number
          id?: never
          min_qty?: number
          name?: string
          qty?: number
          sell_price?: number
          service_count?: number
          shop_id?: string
          short_name?: string
          sku?: string
          unit_label?: string
          unit_size?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_documents: {
        Row: {
          amount: number
          buyer_address: string
          buyer_name: string
          buyer_tax_id: string
          created_at: string
          doc_no: string
          doc_type: string
          id: number
          issued_at: string
          issued_by: string | null
          ticket_id: string
        }
        Insert: {
          amount?: number
          buyer_address?: string
          buyer_name?: string
          buyer_tax_id?: string
          created_at?: string
          doc_no?: string
          doc_type: string
          id?: never
          issued_at?: string
          issued_by?: string | null
          ticket_id: string
        }
        Update: {
          amount?: number
          buyer_address?: string
          buyer_name?: string
          buyer_tax_id?: string
          created_at?: string
          doc_no?: string
          doc_type?: string
          id?: never
          issued_at?: string
          issued_by?: string | null
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_documents_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_item_positions: {
        Row: {
          id: number
          position: string
          price: number
          product: string
          ticket_item_id: number
        }
        Insert: {
          id?: never
          position: string
          price: number
          product: string
          ticket_item_id: number
        }
        Update: {
          id?: never
          position?: string
          price?: number
          product?: string
          ticket_item_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "ticket_item_positions_ticket_item_id_fkey"
            columns: ["ticket_item_id"]
            isOneToOne: false
            referencedRelation: "ticket_items"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_items: {
        Row: {
          actual_qty: Json
          booked: string
          booked_price: number
          category: string
          delivered_at: string | null
          discount_type: string | null
          discount_value: number | null
          finnix_amount: number
          id: number
          received_at: string | null
          interested: string
          interested_price: number
          finnix_doc_no: string
          revenue_kind: string
          rework_qty: Json
          sold: string
          sold_price: number
          ticket_id: string
        }
        Insert: {
          actual_qty?: Json
          booked?: string
          booked_price?: number
          category: string
          delivered_at?: string | null
          discount_type?: string | null
          discount_value?: number | null
          finnix_amount?: number
          id?: never
          received_at?: string | null
          interested?: string
          interested_price?: number
          finnix_doc_no?: string
          revenue_kind?: string
          rework_qty?: Json
          sold?: string
          sold_price?: number
          ticket_id: string
        }
        Update: {
          actual_qty?: Json
          booked?: string
          booked_price?: number
          category?: string
          delivered_at?: string | null
          discount_type?: string | null
          discount_value?: number | null
          finnix_amount?: number
          id?: never
          received_at?: string | null
          interested?: string
          interested_price?: number
          finnix_doc_no?: string
          revenue_kind?: string
          rework_qty?: Json
          sold?: string
          sold_price?: number
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_items_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_memos: {
        Row: {
          author: string | null
          author_name: string
          body: string
          created_at: string
          id: number
          ticket_id: string
        }
        Insert: {
          author?: never
          author_name?: never
          body: string
          created_at?: never
          id?: never
          ticket_id: string
        }
        Update: {
          author?: never
          author_name?: never
          body?: never
          created_at?: never
          id?: never
          ticket_id?: never
        }
        Relationships: [
          {
            foreignKeyName: "ticket_memos_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_payments: {
        Row: {
          amount: number
          attachments: string[]
          id: number
          method: string
          paid_at: string
          ticket_id: string
          type: string
          uid: string
        }
        Insert: {
          amount: number
          attachments?: string[]
          id?: never
          method: string
          paid_at: string
          ticket_id: string
          type: string
          uid?: string
        }
        Update: {
          amount?: number
          attachments?: string[]
          id?: never
          method?: string
          paid_at?: string
          ticket_id?: string
          type?: string
          uid?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_payments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      ticket_status_history: {
        Row: {
          changed_at: string
          id: number
          status: string
          ticket_id: string
        }
        Insert: {
          changed_at?: string
          id?: never
          status: string
          ticket_id: string
        }
        Update: {
          changed_at?: string
          id?: never
          status?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_status_history_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tickets: {
        Row: {
          pay_to_account_id: number | null
          revenue_kind: string
          booking_channel: string
          brand: string
          car_type: string
          color: string
          created_at: string
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          locked: boolean
          drop_off_date: string
          extras: Json
          id: string
          model: string
          phone: string
          pickup_date: string
          plate: string
          retail_customer_id: number | null
          service_type: string
          shop_id: string
          status: string
          tech_by_category: Json
        }
        Insert: {
          pay_to_account_id?: number | null
          revenue_kind?: string
          booking_channel?: string
          brand?: string
          car_type?: string
          color?: string
          created_at?: string
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          locked?: boolean
          drop_off_date: string
          extras?: Json
          id: string
          model?: string
          phone?: string
          pickup_date: string
          plate?: string
          retail_customer_id?: number | null
          service_type?: string
          shop_id: string
          status: string
          tech_by_category?: Json
        }
        Update: {
          pay_to_account_id?: number | null
          revenue_kind?: string
          booking_channel?: string
          brand?: string
          car_type?: string
          color?: string
          created_at?: string
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          locked?: boolean
          drop_off_date?: string
          extras?: Json
          id?: string
          model?: string
          phone?: string
          pickup_date?: string
          plate?: string
          retail_customer_id?: number | null
          service_type?: string
          shop_id?: string
          status?: string
          tech_by_category?: Json
        }
        Relationships: [
          {
            foreignKeyName: "tickets_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_retail_customer_id_fkey"
            columns: ["retail_customer_id"]
            isOneToOne: false
            referencedRelation: "retail_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tickets_status_fkey"
            columns: ["status"]
            isOneToOne: false
            referencedRelation: "statuses"
            referencedColumns: ["key"]
          },
        ]
      }
      user_notice_reads: {
        Row: {
          notice_id: number
          read_at: string
          user_id: string
        }
        Insert: {
          notice_id: number
          read_at?: string
          user_id?: string
        }
        Update: {
          notice_id?: number
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_notice_reads_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "shop_notices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_notice_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notice_state: {
        Row: {
          dismissed_release: number
          seen_release: number
          updated_at: string
          user_id: string
        }
        Insert: {
          dismissed_release?: number
          seen_release?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          dismissed_release?: number
          seen_release?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_notice_state_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_shop_access: {
        Row: {
          shop_id: string
          user_id: string
        }
        Insert: {
          shop_id: string
          user_id: string
        }
        Update: {
          shop_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_shop_access_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_shop_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
        ]
      }
      wholesale_customers: {
        Row: {
          address: string
          id: number
          name: string
          phone: string
        }
        Insert: {
          address?: string
          id?: never
          name: string
          phone?: string
        }
        Update: {
          address?: string
          id?: never
          name?: string
          phone?: string
        }
        Relationships: []
      }
      stock_batches: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string
          doc_no: string
          id: number
          note: string
          qty_received: number
          qty_remaining: number
          received_at: string
          shop_id: string
          stock_id: number
          supplier: string
          unit_cost: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          doc_no?: string
          id?: never
          note?: string
          qty_received: number
          qty_remaining: number
          received_at?: string
          shop_id: string
          stock_id: number
          supplier?: string
          unit_cost?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string
          doc_no?: string
          id?: never
          note?: string
          qty_received?: number
          qty_remaining?: number
          received_at?: string
          shop_id?: string
          stock_id?: number
          supplier?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_batches_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "stock"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movement_batches: {
        Row: {
          batch_id: number
          id: number
          movement_id: number
          qty: number
          unit_cost: number
        }
        Insert: {
          batch_id: number
          id?: never
          movement_id: number
          qty: number
          unit_cost: number
        }
        Update: {
          batch_id?: number
          id?: never
          movement_id?: number
          qty?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_movement_batches_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          cost_total: number
          change: number
          document_id: string
          id: number
          item_name: string
          kind: string
          moved_at: string
          moved_by: string | null
          moved_by_name: string
          note: string
          qty_after: number
          qty_before: number
          shop_id: string
          stock_id: number | null
        }
        Insert: {
          cost_total?: number
          change: number
          document_id?: string
          id?: never
          item_name?: string
          kind: string
          moved_at?: string
          moved_by?: string | null
          moved_by_name?: string
          note?: string
          qty_after: number
          qty_before: number
          shop_id: string
          stock_id?: number | null
        }
        Update: {
          cost_total?: number
          change?: number
          document_id?: string
          id?: never
          item_name?: string
          kind?: string
          moved_at?: string
          moved_by?: string | null
          moved_by_name?: string
          note?: string
          qty_after?: number
          qty_before?: number
          shop_id?: string
          stock_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_stock_id_fkey"
            columns: ["stock_id"]
            isOneToOne: false
            referencedRelation: "stock"
            referencedColumns: ["id"]
          },
        ]
      }
      withdrawals: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          stock_id: number | null
          id: number
          item: string
          qty: number
          shop_id: string
          reason: string
          status: string
          ticket_id: string | null
          type: string
          withdrawn_at: string
          withdrawn_by: string
        }
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          stock_id?: number | null
          id?: never
          item: string
          qty: number
          shop_id: string
          reason?: string
          status?: string
          ticket_id?: string | null
          type: string
          withdrawn_at: string
          withdrawn_by: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          stock_id?: number | null
          id?: never
          item?: string
          qty?: number
          shop_id?: string
          reason?: string
          status?: string
          ticket_id?: string | null
          type?: string
          withdrawn_at?: string
          withdrawn_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "withdrawals_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      ws_commission_schemes: {
        Row: {
          created_at: string
          created_by_name: string
          deduct_bounced: boolean
          effective_from: string
          id: number
          note: string
          shop_id: string | null
          tiers: Json
        }
        Insert: {
          created_at?: string
          created_by_name?: string
          deduct_bounced?: boolean
          effective_from: string
          id?: number
          note?: string
          shop_id?: string | null
          tiers?: Json
        }
        Update: {
          created_at?: string
          created_by_name?: string
          deduct_bounced?: boolean
          effective_from?: string
          id?: number
          note?: string
          shop_id?: string | null
          tiers?: Json
        }
        Relationships: [
          {
            foreignKeyName: "ws_commission_schemes_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      ws_statuses: {
        Row: {
          bg: string
          dot: string
          key: string
          sort_order: number
          text_color: string
        }
        Insert: {
          bg: string
          dot: string
          key: string
          sort_order?: number
          text_color: string
        }
        Update: {
          bg?: string
          dot?: string
          key?: string
          sort_order?: number
          text_color?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_stock_deltas: {
        Args: { p_changes: Json }
        Returns: undefined
      }
      transfer_stock: {
        Args: {
          p_by_name: string
          p_from_stock_id: number
          p_note?: string
          p_qty: number
          p_to_shop_id: string
        }
        Returns: number
      }
      receive_stock: {
        Args: {
          p_by_name: string
          p_doc_no: string
          p_note?: string
          p_qty: number
          p_stock_id: number
          p_supplier: string
          p_unit_cost: number
        }
        Returns: number
      }
      refresh_stock_cost: {
        Args: { p_stock_id: number }
        Returns: undefined
      }
      approve_order_adjustment: {
        Args: { p_on?: string; p_order_id: string; p_uid: string }
        Returns: undefined
      }
      reject_order_adjustment: {
        Args: { p_note?: string; p_order_id: string; p_uid: string }
        Returns: undefined
      }
      bounce_order_payment: {
        Args: { p_note?: string; p_on?: string; p_order_id: string; p_uid: string }
        Returns: undefined
      }
      decide_order_price: {
        Args: { p_approve: boolean; p_order_id: string }
        Returns: undefined
      }
      link_petty_cash_topup: {
        Args: { p_from_account: number | null; p_petty_id: number }
        Returns: number
      }
      skip_petty_cash_topup: {
        Args: { p_petty_id: number }
        Returns: undefined
      }
      topup_petty_cash: {
        Args: {
          p_amount: number
          p_from_account: number | null
          p_note?: string
          p_on?: string
          p_shop: string
        }
        Returns: number
      }
      confirm_order_return: {
        Args: { p_on?: string; p_order_id: string; p_uid: string }
        Returns: undefined
      }
      confirm_order_payment: {
        Args: { p_on?: string; p_order_id: string; p_uid: string }
        Returns: undefined
      }
      count_stock: {
        Args: { p_by_name: string; p_counted: number; p_id: number; p_note?: string }
        Returns: undefined
      }
      move_stock: {
        Args: {
          p_by_name: string
          p_changes: Json
          p_document_id: string
          p_kind: string
          p_note?: string
        }
        Returns: undefined
      }
      current_user_can: { Args: { cap: string }; Returns: boolean }
      current_user_has_nav: { Args: { nav_key: string }; Returns: boolean }
      current_user_role: { Args: never; Returns: string }
      current_user_sees_all_shops: { Args: never; Returns: boolean }
      current_user_shops: { Args: never; Returns: string[] }
      next_expense_doc_no: { Args: { p_date: string; p_shop: string }; Returns: string }
      reset_permissions_to_defaults: { Args: never; Returns: undefined }
      save_order_children: {
        Args: {
          p_adjustments: Json
          p_items: Json
          p_order_id: string
          p_payments: Json
          p_returns: Json
          p_saved_on: string
        }
        Returns: undefined
      }
      save_order_delivery: {
        Args: { p_delivery: Json; p_order_id: string }
        Returns: number
      }
      save_order_installments: {
        Args: { p_installments: Json; p_order_id: string }
        Returns: undefined
      }
      delete_order_delivery: {
        Args: { p_delivery_id: number }
        Returns: Json
      }
      order_delivered_qty: {
        Args: { p_order_id: string }
        Returns: { item_uid: string; qty: number }[]
      }
      order_fully_delivered: {
        Args: { p_order_id: string }
        Returns: boolean
      }
      save_service_visit: {
        Args: {
          p_claim?: Json
          p_id: number | null
          p_points: Json
          p_ticket_id: string
          p_visit: Json
        }
        Returns: number
      }
      save_ticket_children: {
        Args: { p_items: Json; p_payments: Json; p_ticket_id: string }
        Returns: undefined
      }
      record_ticket_document: {
        Args: {
          p_amount: number
          p_buyer_address: string
          p_buyer_name: string
          p_buyer_tax_id: string
          p_doc_no: string
          p_doc_type: string
          p_ticket_id: string
        }
        Returns: undefined
      }
      save_money_transfer: {
        Args: {
          p_amount: number
          p_fee?: number
          p_fee_account_id?: number | null
          p_fee_category?: string
          p_from_account_id: number | null
          p_moved_at: string
          p_note: string
          p_shop: string
          p_to_account_id: number | null
        }
        Returns: number
      }
      delete_money_transfer: {
        Args: { p_id: number }
        Returns: undefined
      }
      save_insurance_policy: {
        Args: { p_claims: Json; p_id: number; p_policy: Json; p_ticket_id: string }
        Returns: number
      }
      save_ticket_item_finnix_docs: {
        Args: { p_docs: Json; p_ticket_id: string }
        Returns: undefined
      }
      save_ticket_extras: {
        Args: { p_extras: Json; p_ticket_id: string }
        Returns: undefined
      }
      save_ticket_tech: {
        Args: {
          p_actual_qty: Json
          p_extras: Json
          p_tech_by_category: Json
          p_ticket_id: string
        }
        Returns: undefined
      }
      save_shop: {
        Args: { p_id: string; p_name: string; p_sort?: number }
        Returns: string
      }
    }
    Enums: {
      permission_type: "nav" | "dashboard_widget" | "module_capability"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  pos: {
    Enums: {
      permission_type: ["nav", "dashboard_widget", "module_capability"],
    },
  },
} as const

