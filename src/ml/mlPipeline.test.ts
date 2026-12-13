import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSyntheticDataset } from './datasetGenerator';
import {
  extractRawEngineeredFeatures,
  validateAndCleanDataset,
} from './cleaningAndFeatures';
import {
  DEFAULT_SETTINGS,
  explainCustomerPrediction,
  runDisengagementSimulation,
  scoreAllCustomers,
  trainModelsPipeline,
} from './mlEngine';
import {
  parseAndValidateCustomerCsv,
  serializeCustomersToCsv,
} from './csvUtils';
import type { InteractionEvent } from './types';

test('Synthetic dataset generates >= 5000 unique customers including CUST-1024 and interaction history', () => {
  const { customers, interactions } = generateSyntheticDataset(5200, 42);
  assert.equal(customers.length, 5200);
  const uniqueIds = new Set(customers.map((c) => c.customer_id));
  assert.equal(uniqueIds.size, 5200);

  const cust1024 = customers.find((c) => c.customer_id === 'CUST-1024');
  assert.ok(cust1024, 'CUST-1024 should exist');
  assert.ok(interactions.length > customers.length * 2);

  // Verify realistic class imbalance (between 12% and 45%)
  const convRate = customers.filter((c) => c.conversion_status === 1).length / customers.length;
  assert.ok(convRate > 0.12 && convRate < 0.45, `Unexpected conversion rate: ${convRate}`);
});

test('Feature engineering handles zero denominators and missing fields safely', () => {
  const { customers } = generateSyntheticDataset(5000, 11);
  const sample = {
    ...customers[0],
    total_calls: null,
    total_messages_sent: 0,
    total_messages_replied: 0,
    follow_up_count: 0,
    successful_follow_ups: 0,
    email_open_count: 0,
    email_click_count: 0,
    average_response_time_minutes: 0,
  };
  const eng = extractRawEngineeredFeatures(sample, []);
  for (const [k, v] of Object.entries(eng)) {
    assert.ok(Number.isFinite(v), `Feature ${k} must be finite, got ${v}`);
  }
  assert.equal(eng.message_response_rate, 0);
  assert.equal(eng.follow_up_success_rate, 0);
});

test('ML pipeline trains Random Forest & Logistic Regression genuinely with held-out ROC-AUC > 0.72', () => {
  const { customers, interactions } = generateSyntheticDataset(5000, 2026);
  const intMap = new Map<string, InteractionEvent[]>();
  for (const ev of interactions) {
    const arr = intMap.get(ev.customer_id) ?? [];
    arr.push(ev);
    intMap.set(ev.customer_id, arr);
  }

  const { cleanedCustomers, bundle } = trainModelsPipeline(customers, intMap, 2026);
  assert.equal(cleanedCustomers.length, 5000);
  assert.ok(bundle.evaluation.testSize >= 950);
  assert.ok(bundle.evaluation.randomForest.rocAuc > 0.72, `RF AUC: ${bundle.evaluation.randomForest.rocAuc}`);
  assert.ok(bundle.evaluation.logisticRegression.rocAuc > 0.72, `LR AUC: ${bundle.evaluation.logisticRegression.rocAuc}`);
  assert.ok(bundle.evaluation.randomForest.brierScoreCalibrated <= 0.25);
  assert.ok(bundle.evaluation.logisticRegression.brierScoreCalibrated <= 0.25);

  const scored = scoreAllCustomers(cleanedCustomers, intMap, bundle, DEFAULT_SETTINGS);
  const cust1024 = scored.find((c) => c.customer_id === 'CUST-1024');
  assert.ok(cust1024);
  assert.equal(cust1024.lead_priority, 'HOT');

  // Explainable AI works for both models
  const expLr = explainCustomerPrediction(cust1024, intMap.get('CUST-1024') ?? [], bundle, 'logistic_regression', DEFAULT_SETTINGS);
  const expRf = explainCustomerPrediction(cust1024, intMap.get('CUST-1024') ?? [], bundle, 'random_forest', DEFAULT_SETTINGS);
  assert.ok(expLr.positiveFactors.length > 0);
  assert.ok(expRf.positiveFactors.length > 0);

  // Dynamic simulation recalculates genuinely across 5 events
  const sim = runDisengagementSimulation(cust1024, intMap.get('CUST-1024') ?? [], bundle, DEFAULT_SETTINGS);
  assert.equal(sim.steps.length, 5);
  assert.ok(sim.after.calibratedProbability < sim.before.calibratedProbability);
});

test('CSV export and strict schema validation round-trip cleanly and reject missing columns', () => {
  const { customers } = generateSyntheticDataset(5000, 7);
  const csv = serializeCustomersToCsv(customers.slice(0, 25));
  const parsed = parseAndValidateCustomerCsv(csv);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.records.length, 25);

  const { cleaned } = validateAndCleanDataset(parsed.records);
  assert.equal(cleaned.length, 25);

  const badCsv = 'customer_id,customer_name\nCUST-1,Alice';
  const badParsed = parseAndValidateCustomerCsv(badCsv);
  assert.equal(badParsed.valid, false);
  assert.ok(badParsed.missingColumnNames.length > 0);

  const formulaCustomer = {
    ...customers[0],
    customer_id: 'CUST-9999',
    customer_name: '=CMD|\'/C calc\'!A0',
  };
  const exportedFormulaCsv = serializeCustomersToCsv([formulaCustomer]);
  assert.ok(exportedFormulaCsv.includes("'=CMD|'/C calc'!A0"), 'Formula prefix must be neutralized on CSV export');
});
