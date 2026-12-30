export type DecisionType = "APPROVED" | "NEEDS_REVIEW" | "INFO_REQUESTED" | "REJECTED";
export type RuleStatus = "pass" | "fail" | "warn" | "skip";
export type DataMode = "live" | "preview";

export interface FieldMeta {
  confidence: number;
  page: number;
  text_span?: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

export interface InvoiceLine {
  description: string;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  amount: number | string;
}

export interface ExtractionData {
  vendor_name?: string | null;
  vendor_tax_id?: string | null;
  vendor_email_domain?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  due_date?: string | null;
  po_reference?: string | null;
  currency?: string | null;
  subtotal?: string | number | null;
  tax_amount?: string | number | null;
  total?: string | number | null;
  notes?: string | null;
  lines?: InvoiceLine[];
  missing_fields?: { field: string; reason: string }[];
  field_meta?: Record<string, FieldMeta>;
}

export interface RuleTraceItem {
  rule_id: string;
  name: string;
  status: RuleStatus;
  message: string;
  observed?: string | number | null;
  threshold?: string | number | null;
  unit?: string;
  reason_codes?: string[];
}

export interface VendorMatch {
  vendor_id?: string | null;
  matched_name?: string | null;
  status: string;
  match_score: number;
  match_basis?: string[];
  bank_matches_master?: boolean | null;
  bank_observed_last4?: string | null;
  category?: string;
  compliance_tag?: string;
}

export interface PoCandidate {
  po_number: string;
  score: number;
  components: {
    amount: number;
    description: number;
    date_window: number;
    currency: number;
  };
}

export interface PoLedger {
  po_number: string;
  status: string;
  po_total: string | number;
  billed_to_date: string | number;
  this_invoice: string | number;
  remaining_before: string | number;
  remaining_after: string | number;
}

export interface PoMatch {
  method: "explicit" | "implied" | "none";
  po_number?: string | null;
  score?: number | null;
  margin?: number | null;
  note?: string;
  candidates?: PoCandidate[];
  ledger?: PoLedger | null;
}

export interface VendorEmailDraft {
  to?: string | null;
  subject: string;
  body: string;
}

export interface ExplanationData {
  vendor_email?: VendorEmailDraft | null;
  used_template_fallback?: boolean;
}

export interface NextAction {
  kind: string;
  target?: string;
  detail?: string;
}

export interface DecisionDetail {
  decision: DecisionType;
  reason_codes: string[];
  rationale: string;
  rule_trace: RuleTraceItem[];
  evidence: unknown[];
  confidence: number;
  next_action: NextAction;
  security_flag: boolean;
  config_version: string;
}

export interface RunSummary {
  id: string;
  created_at: string;
  file_name: string;
  status: "running" | "completed" | "errored";
  decision: DecisionType | null;
  system_decision: DecisionType | null;
  reviewed: boolean;
  vendor_id: string | null;
  vendor_name: string | null;
  invoice_number: string | null;
  total: string | null;
  currency: string | null;
  reason_codes: string[];
  security_flag: boolean;
  duration_ms: number | null;
  llm_mode: string;
  sample_name: string | null;
  category?: string;
  po_number?: string | null;
  confidence?: number;
  rationale?: string;
  next_action?: NextAction;
  scanned?: boolean;
}

export interface RunEvent {
  seq: number;
  stage: string;
  status: "started" | "completed" | "failed";
  summary: string;
  payload: Record<string, unknown>;
  duration_ms: number | null;
  ts?: string;
}

export interface ReviewRecord {
  reviewer: string;
  action: string;
  note: string;
  created_at: string;
}

export interface AuditRecord {
  ts: string;
  actor: string;
  event: string;
  detail: Record<string, unknown>;
}

export interface RunDetail {
  run: RunSummary;
  decision: DecisionDetail | null;
  context: {
    ingest?: { page_count?: number; sha256?: string };
    triage?: { scanned?: boolean; injection_findings?: string[] };
    extract?: { extraction?: ExtractionData; llm_mode?: string; grounding_warnings?: string[] };
    vendor?: VendorMatch;
    po?: PoMatch;
    explanation?: ExplanationData;
  } | null;
  events: RunEvent[];
  reviews: ReviewRecord[];
  audit: AuditRecord[];
}

export interface SampleItem {
  name: string;
  folder: "happy" | "edge" | "eval";
  scenario: string;
  title: string;
  blurb: string;
  scanned: boolean;
  pages: number;
  expected_decision: DecisionType;
  vendor_name?: string;
  category?: string;
  amount_label?: string;
  highlights?: string[];
}

export interface DashboardMetrics {
  total_runs: number;
  by_decision: Record<string, number>;
  touchless_rate: number;
  touchless_count: number;
  avg_seconds: number;
  exceptions: number;
  overrides: number;
  blocked_amount: Record<string, string>;
  minutes_saved: number;
  manual_minutes_assumption: number;
  reason_codes: { code: string; count: number }[];
  over_time: (Record<string, number | string> & { day: string })[];
  pending_review: number;
}

export interface RuleDefinition {
  name: string;
  enabled: boolean;
  severity: string;
  params: Record<string, string | number | boolean | Record<string, unknown>>;
  emits: string[];
}

export interface PolicyStep {
  step: number;
  name: string;
  when_any: string[];
  outcome: DecisionType;
  outcome_overrides?: boolean;
}

export interface RulesConfigResponse {
  version: string;
  label: string;
  rules: Record<string, RuleDefinition>;
  policy: {
    precedence: PolicyStep[];
    unknown_vendor_outcome?: DecisionType;
    default: { outcome: DecisionType };
  };
  overrides: Record<string, unknown>;
  versions: { version: string; created_at: string }[];
}

export interface SimulationResult {
  original_decision: DecisionType;
  decision: DecisionType;
  changed: boolean;
  config_version: string;
  rules_changed: {
    rule_id: string;
    name: string;
    before: RuleStatus;
    after: RuleStatus;
    message: string;
  }[];
}

export interface VendorRecord {
  id: string;
  name: string;
  tax_id: string;
  country: string;
  status: "approved" | "on_hold" | "blocked";
  email_domain: string;
  bank_last4?: string;
  bank_iban?: string;
  category?: string;
  compliance_tag?: string;
  tolerance_override?: string;
}

export interface PoLineRecord {
  line_no: number;
  description: string;
  quantity: string;
  unit_price: string;
  amount: string;
}

export interface PoRecord {
  po_number: string;
  vendor_id: string;
  currency: string;
  total: string;
  status: "open" | "closed" | "cancelled";
  po_date: string | null;
  description: string;
  billed: string;
  remaining: string;
  category?: string;
  lines: PoLineRecord[];
}

export interface MasterDataResponse {
  vendors: VendorRecord[];
  purchase_orders: PoRecord[];
}

export interface HealthStatus {
  status: string;
  service: string;
  version: string;
  mode: DataMode;
  llm: {
    provider: string;
    mode: string;
    model: string;
    vision_model?: string;
    has_key: boolean;
    cache_entries: number;
  };
  access: { passphrase_required: boolean };
  limits: { max_upload_mb: number; max_pages: number };
  as_of_date: string;
  config_version: string;
  runs: number;
}
