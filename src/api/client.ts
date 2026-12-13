import type {
  AppSettings,
  CustomerRecord,
  DatasetQualityStats,
  DisengagementSimulationReport,
  EnrichedCustomer,
  InteractionEvent,
  ModelEvaluationReport,
  ModelType,
  PredictionExplanation,
  ReactivationStrategyResult,
} from '../ml/types';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      data
    );
  }
  return data as T;
}

export interface DashboardPayload {
  kpis: {
    totalCustomers: number;
    hotLeads: number;
    warmLeads: number;
    coldLeads: number;
    dormantCustomers: number;
    predictedConversions: number;
    actualConversions: number;
    overallConversionRate: number;
  };
  priorityDistribution: { name: string; count: number; color: string }[];
  conversionAnalysis: { name: string; count: number }[];
  engagementTrends: {
    daily: { period: string; avgEngagement: number; interactions: number; conversions: number }[];
    weekly: { period: string; avgEngagement: number; interactions: number; conversions: number }[];
    monthly: { period: string; avgEngagement: number; interactions: number; conversions: number }[];
  };
  probabilityDistribution: { range: string; count: number }[];
  categoryAnalysis: {
    category: string;
    total: number;
    hot: number;
    actualConversions: number;
    predictedConversions: number;
  }[];
  dormantAnalysis: { status: string; count: number; key: string }[];
  interactionChannels: { channel: string; count: number }[];
  modelSummary: {
    preferredModel: ModelType;
    trainedAt: string;
    rfAuc: number;
    lrAuc: number;
  };
}

export interface PaginatedCustomers {
  items: EnrichedCustomer[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DormantCustomerRow extends EnrichedCustomer {
  previous_probability: number | null;
  unanswered_follow_ups: number;
  message_response_rate: number | null;
}

export interface DormantCustomersPayload {
  summary: Record<string, number>;
  items: DormantCustomerRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const api = {
  health: () =>
    requestJson<{
      status: string;
      service: string;
      timestamp: string;
      geminiConfigured: boolean;
      datasetRecords: number;
      modelsTrainedAt: string;
    }>('/api/health'),

  getDashboard: (params?: { category?: string; startDate?: string; endDate?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params?.startDate) qs.set('startDate', params.startDate);
    if (params?.endDate) qs.set('endDate', params.endDate);
    const q = qs.toString();
    return requestJson<DashboardPayload>(`/api/dashboard${q ? `?${q}` : ''}`);
  },

  getCustomers: (params: {
    page?: number;
    limit?: number;
    search?: string;
    priority?: string;
    category?: string;
    activityStatus?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
  }) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search) qs.set('search', params.search);
    if (params.priority) qs.set('priority', params.priority);
    if (params.category) qs.set('category', params.category);
    if (params.activityStatus) qs.set('activityStatus', params.activityStatus);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    return requestJson<PaginatedCustomers>(`/api/customers?${qs.toString()}`);
  },

  getCustomerProfile: (id: string, model?: ModelType) =>
    requestJson<{
      customer: EnrichedCustomer;
      interactions: InteractionEvent[];
      explanation: PredictionExplanation;
      reactivationLogs: ReactivationStrategyResult[];
    }>(`/api/customers/${encodeURIComponent(id)}${model ? `?model=${model}` : ''}`),

  predictAdhoc: (payload: Partial<CustomerRecord> & { model?: ModelType }) =>
    requestJson<{ prediction: EnrichedCustomer; explanation: PredictionExplanation }>(
      '/api/predict',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  addInteraction: (
    customerId: string,
    payload: {
      channel: InteractionEvent['channel'];
      direction: InteractionEvent['direction'];
      outcome: InteractionEvent['outcome'];
      duration_minutes: number;
      response_time_minutes: number | null;
      notes: string;
      followUpSuccessful?: boolean;
    }
  ) =>
    requestJson<{
      customer: EnrichedCustomer;
      interaction: InteractionEvent;
      explanation: PredictionExplanation;
    }>(`/api/customers/${encodeURIComponent(customerId)}/interactions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recalculateCustomer: (customerId: string) =>
    requestJson<{ customer: EnrichedCustomer }>(
      `/api/customers/${encodeURIComponent(customerId)}/recalculate`,
      { method: 'POST' }
    ),

  getModelEvaluation: () =>
    requestJson<{
      evaluation: ModelEvaluationReport;
      preferredModel: ModelType;
      useCalibratedProbabilities: boolean;
    }>('/api/models/evaluation'),

  trainModels: (seed?: number) =>
    requestJson<{
      message: string;
      evaluation: ModelEvaluationReport;
      qualityStats: DatasetQualityStats;
    }>('/api/models/train', { method: 'POST', body: JSON.stringify({ seed }) }),

  getDormantCustomers: (params: { status?: string; search?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return requestJson<DormantCustomersPayload>(`/api/dormant-customers?${qs.toString()}`);
  },

  generateReactivation: (payload: {
    customer_id: string;
    approach: string;
    tone: string;
    customGoal?: string;
  }) =>
    requestJson<{ strategy: ReactivationStrategyResult }>('/api/reactivation/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReactivationLogs: (customerId?: string) =>
    requestJson<{ logs: ReactivationStrategyResult[] }>(
      `/api/reactivation/logs${customerId ? `?customer_id=${encodeURIComponent(customerId)}` : ''}`
    ),

  updateReactivationLog: (
    id: string,
    payload: {
      used?: boolean;
      whatsapp_message?: string;
      email_subject?: string;
      email_body?: string;
    }
  ) =>
    requestJson<{ strategy: ReactivationStrategyResult }>(
      `/api/reactivation/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),

  runDisengagementSimulation: (customerId: string = 'CUST-1024') =>
    requestJson<{ simulation: DisengagementSimulationReport }>('/api/simulation/disengagement', {
      method: 'POST',
      body: JSON.stringify({ customer_id: customerId }),
    }),

  getDataStats: () =>
    requestJson<{
      stats: DatasetQualityStats;
      preview: EnrichedCustomer[];
      trainedAt: string;
    }>('/api/data/stats'),

  generateDataset: (count: number) =>
    requestJson<{
      message: string;
      stats: DatasetQualityStats;
      evaluation: ModelEvaluationReport;
    }>('/api/data/generate', { method: 'POST', body: JSON.stringify({ count }) }),

  cleanDataset: () =>
    requestJson<{ message: string; stats: DatasetQualityStats }>('/api/data/clean', {
      method: 'POST',
    }),

  uploadCsv: (csvText: string, confirmOverwrite: boolean) =>
    requestJson<{
      previewOnly?: boolean;
      requiresConfirmation?: boolean;
      warnings?: string[];
      stats: DatasetQualityStats;
      previewRows?: CustomerRecord[];
      message?: string;
      evaluation?: ModelEvaluationReport;
    }>('/api/data/upload', {
      method: 'POST',
      body: JSON.stringify({ csvText, confirmOverwrite }),
    }),

  resetAllData: () =>
    requestJson<{ message: string; totalCustomers: number }>('/api/data/reset', {
      method: 'POST',
      body: JSON.stringify({ confirmReset: true }),
    }),

  getSettings: () =>
    requestJson<{ settings: AppSettings; geminiConfigured: boolean }>('/api/settings'),

  updateSettings: (settings: Partial<AppSettings>) =>
    requestJson<{ settings: AppSettings; rescoredCount: number }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
};
