import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Play, X } from 'lucide-react';
import type { NavPageId } from './Layout';

export interface DemoStep {
  step: number;
  title: string;
  description: string;
  targetPage: NavPageId;
  actionLabel: string;
}

export const DEMO_STEPS: DemoStep[] = [
  {
    step: 1,
    title: '5,000+ Synthetic Customer Dataset',
    description: 'Inspect the 5,500 unique synthetic customer records, missing-value telemetry, and multi-event interaction histories persisted in SQLite.',
    targetPage: 'dataset',
    actionLabel: 'Inspect Dataset & Quality Stats',
  },
  {
    step: 2,
    title: 'Executive Customer Behaviour Analysis',
    description: 'Review dynamically computed KPIs, conversion probability bins, engagement trends, and category distributions across all customers.',
    targetPage: 'overview',
    actionLabel: 'View Executive Dashboard',
  },
  {
    step: 3,
    title: 'Trained Random Forest & Logistic Regression',
    description: 'Test both trained classifiers interactively in the prediction sandbox on raw and calibrated probabilities.',
    targetPage: 'predictions',
    actionLabel: 'Test Live ML Predictor',
  },
  {
    step: 4,
    title: 'Model Comparison & Held-Out Evaluation',
    description: 'Compare Accuracy, Precision, Recall, F1, ROC-AUC, Brier Score, Confusion Matrices, ROC/PR curves, and Platt Calibration.',
    targetPage: 'evaluation',
    actionLabel: 'Compare Model Evaluation',
  },
  {
    step: 5,
    title: 'Lead Intelligence & Priority Tiers',
    description: 'Filter and sort Hot (75%+), Warm (40–74%), and Cold (<40%) leads scored directly by the active ML model.',
    targetPage: 'lead-intelligence',
    actionLabel: 'Explore Lead Intelligence',
  },
  {
    step: 6,
    title: 'Dormant & Disengaged Detection',
    description: 'Identify Active, At Risk, Dormant, and Disengaged customers while safely isolating Incomplete Interaction Histories.',
    targetPage: 'dormant',
    actionLabel: 'Open Dormant Customers',
  },
  {
    step: 7,
    title: 'Personalised Gemini AI Reactivation',
    description: 'Generate contextual reactivation strategies, disengagement hypotheses, and ready-to-use WhatsApp and Email drafts via Gemini.',
    targetPage: 'reactivation',
    actionLabel: 'Open AI Reactivation Studio',
  },
  {
    step: 8,
    title: 'Explainable AI & Responsible AI Audit',
    description: 'Inspect why CUST-1024 received its conversion score, alongside global permutation importance, fairness audit, and leakage safeguards.',
    targetPage: 'explainable-ai',
    actionLabel: 'Inspect Explainable AI',
  },
  {
    step: 9,
    title: 'Advanced Challenge: Disengagement Simulation',
    description: 'Trigger the 5-event behavioural decay simulation on CUST-1024 and observe engineered features and ML probabilities update step-by-step.',
    targetPage: 'simulation',
    actionLabel: 'Open Simulation Studio',
  },
  {
    step: 10,
    title: 'Before & After Impact + Dynamic Profile Update',
    description: 'Review the Before vs. After comparison and log live customer interactions in Customer Management to verify continuous adaptation.',
    targetPage: 'simulation',
    actionLabel: 'Review Before & After Results',
  },
];

interface DemoModePanelProps {
  open: boolean;
  currentStep: number;
  onSelectStep: (stepIndex: number) => void;
  onClose: () => void;
}

export const DemoModePanel: React.FC<DemoModePanelProps> = ({
  open,
  currentStep,
  onSelectStep,
  onClose,
}) => {
  if (!open) return null;
  const active = DEMO_STEPS[currentStep] ?? DEMO_STEPS[0];

  return (
    <div
      role="region"
      aria-label="Competition Demo Mode Guide"
      className="mb-6 rounded-xl border border-[#7C3AED]/40 bg-white dark:bg-[#101828] p-4 shadow-sm"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7C3AED]">
            <Play className="w-3.5 h-3.5" />
            <span>GUIDED DEMO MODE · STEP {active.step} OF {DEMO_STEPS.length}</span>
          </div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {active.step}. {active.title}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-3xl">
            {active.description}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={currentStep === 0}
            onClick={() => onSelectStep(Math.max(0, currentStep - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#1D2939]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Prev
          </button>

          <button
            type="button"
            disabled={currentStep === DEMO_STEPS.length - 1}
            onClick={() => onSelectStep(Math.min(DEMO_STEPS.length - 1, currentStep + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7C3AED] hover:bg-violet-700 text-white text-xs font-medium disabled:opacity-40"
          >
            Next Step
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Demo Mode"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Step Indicator Strip */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto pb-1">
        {DEMO_STEPS.map((st, idx) => {
          const isCur = idx === currentStep;
          const isDone = idx < currentStep;
          return (
            <button
              key={st.step}
              type="button"
              onClick={() => onSelectStep(idx)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                isCur
                  ? 'bg-[#7C3AED] text-white'
                  : isDone
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                    : 'bg-slate-100 dark:bg-[#1D2939] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {isDone && <CheckCircle2 className="w-3 h-3" />}
              <span>S{st.step}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
