export type PaymentStatus =
  | "success"
  | "pending"
  | "failed"
  | "reversed"
  | "unknown";

export type PaymentSortOption =
  | "date_desc"
  | "date_asc"
  | "amount_desc"
  | "amount_asc";

export interface PaymentRecord {
  id: string;
  reference: string;
  event_type: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  payer_name: string | null;
  payer_email: string | null;
  payer_phone: string | null;
  payer_id: string | null;
  tax_type: string | null;
  channel: string | null;
  provider: string | null;
  paid_at: string;
  received_at: string;
  signature_valid: number | null;
  source_ip: string | null;
  headers_json: string | null;
  raw_payload: string;
  is_test: number;
  delivery_count: number;
}

export interface WebhookLogRecord {
  id: string;
  method: string;
  path: string;
  status_code: number;
  signature_valid: number | null;
  source_ip: string | null;
  headers_json: string | null;
  raw_body: string;
  error_message: string | null;
  payment_id: string | null;
  deduplicated: number;
  received_at: string;
}

export interface DashboardSummary {
  totalRevenue: number;
  totalTransactions: number;
  successCount: number;
  pendingCount: number;
  failedCount: number;
  reversedCount: number;
  unknownCount: number;
  successRate: number;
  averageAmount: number;
  todayRevenue: number;
  todayCount: number;
  dailySeries: Array<{
    date: string;
    label: string;
    revenue: number;
    count: number;
  }>;
  monthlySeries: Array<{
    month: string;
    label: string;
    revenue: number;
    count: number;
  }>;
  topPayers: Array<{
    name: string;
    payerId: string | null;
    revenue: number;
    count: number;
  }>;
  byTaxType: Array<{
    name: string;
    revenue: number;
    count: number;
  }>;
  byChannel: Array<{
    name: string;
    revenue: number;
    count: number;
  }>;
}
