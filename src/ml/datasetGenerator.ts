import { SeededPRNG, clamp, sigmoid } from './prng';
import type {
  ActivityStatus,
  CustomerRecord,
  EnquiryCategory,
  InteractionChannel,
  InteractionEvent,
  InteractionOutcome,
} from './types';

const FIRST_NAMES = [
  'Aarav', 'Maya', 'Liam', 'Sophia', 'Noah', 'Priya', 'Ethan', 'Zara', 'Lucas', 'Ananya',
  'Oliver', 'Elena', 'Marcus', 'Nadia', 'Daniel', 'Hannah', 'Rohan', 'Claire', 'Victor', 'Chloe',
  'Siddharth', 'Amara', 'Julian', 'Leila', 'Benjamin', 'Fatima', 'Gabriel', 'Sana', 'Nathan', 'Grace',
  'Kiran', 'Isabelle', 'Adrian', 'Meera', 'Owen', 'Tessa', 'Arjun', 'Eva', 'Caleb', 'Nora',
  'Henry', 'Riya', 'Sebastian', 'Camille', 'Isaac', 'Lydia', 'Dev', 'Iris', 'Mateo', 'Clara',
];

const LAST_NAMES = [
  'Patel', 'Chen', 'Williams', 'Rodriguez', 'Nair', 'Schmidt', 'Kim', 'Okafor', 'Bennett', 'Sharma',
  'Nguyen', 'Alvarez', 'Kowalski', 'Singh', 'Mercer', 'Tanaka', 'Haddad', 'Foster', 'Reddy', 'Moreau',
  'Brooks', 'Iyer', 'Lindqvist', 'Kapoor', 'Hayes', 'Fernandez', 'Park', 'Das', 'Sato', 'Morrison',
  'Vargas', 'Mehta', 'Gallagher', 'Kulkarni', 'Rossi', 'Malik', 'Cooper', 'Sinha', 'Bauer', 'Coleman',
];

const DOMAINS = [
  'apexops.example', 'novacloud.example', 'meridianhq.example', 'veritasgroup.example',
  'crestline.example', 'stratagem.example', 'harborworks.example', 'pulsemetrics.example',
  'kinetixlab.example', 'northstar.example',
];

const CATEGORIES: readonly EnquiryCategory[] = [
  'Product enquiry',
  'Service enquiry',
  'Pricing enquiry',
  'Consultation',
  'General enquiry',
];

const CATEGORY_WEIGHTS = [0.28, 0.22, 0.22, 0.16, 0.12];

export const REFERENCE_DATE_STR = '2026-12-12';
const REFERENCE_DATE_MS = Date.parse(`${REFERENCE_DATE_STR}T12:00:00Z`);

function addDays(baseMs: number, deltaDays: number): string {
  const d = new Date(baseMs + deltaDays * 86400000);
  return d.toISOString().slice(0, 10);
}

function classifyActivity(daysInactive: number | null, hasIncomplete: boolean): ActivityStatus {
  if (daysInactive === null) {
    return hasIncomplete ? 'INCOMPLETE_HISTORY' : 'UNKNOWN';
  }
  if (daysInactive <= 15) return 'ACTIVE';
  if (daysInactive <= 30) return 'AT_RISK';
  if (daysInactive <= 60) return 'DORMANT';
  return 'DISENGAGED';
}

export interface GeneratedDataset {
  customers: CustomerRecord[];
  interactions: InteractionEvent[];
}

export function generateSyntheticDataset(
  count: number = 5500,
  seed: number = 20261212
): GeneratedDataset {
  const safeCount = Math.max(5000, Math.min(12000, count));
  const rng = new SeededPRNG(seed);
  const customers: CustomerRecord[] = [];
  const interactions: InteractionEvent[] = [];

  for (let i = 0; i < safeCount; i++) {
    const idNum = 1000 + i;
    const customerId = `CUST-${idNum}`;
    const isFeaturedCust1024 = customerId === 'CUST-1024';

    const first = isFeaturedCust1024 ? 'Aarav' : rng.pick(FIRST_NAMES);
    const last = isFeaturedCust1024 ? 'Mehta' : rng.pick(LAST_NAMES);
    const customerName = `${first} ${last}`;
    const email = `${first.toLowerCase()}.${last.toLowerCase()}.${idNum}@${rng.pick(DOMAINS)}`;
    const phone = `+1-555-${String(200 + (idNum % 790)).padStart(3, '0')}-${String((idNum * 37) % 10000).padStart(4, '0')}`;

    const category: EnquiryCategory = isFeaturedCust1024
      ? 'Consultation'
      : rng.weightedPick(CATEGORIES, CATEGORY_WEIGHTS);

    // Behavioural archetype determines realistic correlations without deterministic leakage
    // Archetypes: 0 = High-Intent Fast, 1 = Steady Moderate, 2 = Slow Price-Sensitive,
    // 3 = Dropped/Dormant, 4 = Low-Engagement Cold, 5 = Incomplete History
    const archetype = isFeaturedCust1024
      ? 0
      : rng.weightedPick([0, 1, 2, 3, 4, 5], [0.22, 0.24, 0.18, 0.17, 0.13, 0.06]);

    const enquiryOffsetDays = isFeaturedCust1024
      ? -28
      : -rng.int(6, 175);
    const enquiryDate = addDays(REFERENCE_DATE_MS, enquiryOffsetDays);

    let totalCalls: number | null;
    let avgCallDuration: number | null;
    let totalMsgSent: number | null;
    let totalMsgReplied: number | null;
    let emailOpens: number | null;
    let emailClicks: number | null;
    let avgRespMinutes: number | null;
    let followUps: number | null;
    let successfulFollowUps: number | null;
    let websiteVisits: number | null;
    let interestLevel: number | null;
    let daysInactive: number | null;

    if (archetype === 0) {
      // Highly engaged, quick responder
      totalCalls = isFeaturedCust1024 ? 6 : rng.int(3, 10);
      avgCallDuration = isFeaturedCust1024 ? 14.5 : Number(rng.range(7.5, 22.0).toFixed(1));
      totalMsgSent = isFeaturedCust1024 ? 12 : rng.int(6, 18);
      totalMsgReplied = isFeaturedCust1024
        ? 10
        : Math.max(1, Math.round(totalMsgSent * rng.range(0.68, 0.96)));
      emailOpens = isFeaturedCust1024 ? 7 : rng.int(3, 11);
      emailClicks = isFeaturedCust1024 ? 4 : rng.int(1, Math.max(1, emailOpens));
      avgRespMinutes = isFeaturedCust1024 ? 18 : Math.round(rng.range(8, 55));
      followUps = isFeaturedCust1024 ? 4 : rng.int(2, 6);
      successfulFollowUps = isFeaturedCust1024
        ? 3
        : Math.max(1, Math.round(followUps * rng.range(0.6, 0.95)));
      websiteVisits = isFeaturedCust1024 ? 9 : rng.int(5, 16);
      interestLevel = isFeaturedCust1024 ? 9 : rng.int(7, 10);
      daysInactive = isFeaturedCust1024 ? 3 : rng.int(0, Math.min(12, Math.abs(enquiryOffsetDays)));
    } else if (archetype === 1) {
      // Moderately engaged steady lead
      totalCalls = rng.int(2, 6);
      avgCallDuration = Number(rng.range(4.0, 12.5).toFixed(1));
      totalMsgSent = rng.int(5, 14);
      totalMsgReplied = Math.round(totalMsgSent * rng.range(0.4, 0.72));
      emailOpens = rng.int(2, 7);
      emailClicks = rng.int(0, Math.min(4, emailOpens));
      avgRespMinutes = Math.round(rng.range(45, 210));
      followUps = rng.int(2, 6);
      successfulFollowUps = Math.round(followUps * rng.range(0.3, 0.68));
      websiteVisits = rng.int(2, 9);
      interestLevel = rng.int(5, 8);
      daysInactive = rng.int(4, Math.min(24, Math.abs(enquiryOffsetDays)));
    } else if (archetype === 2) {
      // Slow responder, pricing/service evaluator
      totalCalls = rng.int(1, 4);
      avgCallDuration = Number(rng.range(2.5, 9.5).toFixed(1));
      totalMsgSent = rng.int(4, 12);
      totalMsgReplied = Math.round(totalMsgSent * rng.range(0.25, 0.55));
      emailOpens = rng.int(1, 5);
      emailClicks = rng.int(0, Math.min(2, emailOpens));
      avgRespMinutes = Math.round(rng.range(180, 950));
      followUps = rng.int(2, 7);
      successfulFollowUps = Math.round(followUps * rng.range(0.15, 0.5));
      websiteVisits = rng.int(1, 6);
      interestLevel = rng.int(4, 7);
      daysInactive = rng.int(10, Math.min(38, Math.abs(enquiryOffsetDays)));
    } else if (archetype === 3) {
      // Previously active, stopped responding -> At risk / Dormant / Disengaged
      totalCalls = rng.int(1, 5);
      avgCallDuration = Number(rng.range(2.0, 10.0).toFixed(1));
      totalMsgSent = rng.int(6, 15);
      totalMsgReplied = Math.round(totalMsgSent * rng.range(0.15, 0.45));
      emailOpens = rng.int(1, 5);
      emailClicks = rng.int(0, 2);
      avgRespMinutes = Math.round(rng.range(120, 720));
      followUps = rng.int(3, 8);
      successfulFollowUps = Math.round(followUps * rng.range(0.05, 0.35));
      websiteVisits = rng.int(1, 5);
      interestLevel = rng.int(3, 7);
      daysInactive = rng.int(20, Math.min(120, Math.max(22, Math.abs(enquiryOffsetDays))));
    } else if (archetype === 4) {
      // Low engagement cold lead
      totalCalls = rng.int(0, 2);
      avgCallDuration = totalCalls === 0 ? 0 : Number(rng.range(1.0, 4.5).toFixed(1));
      totalMsgSent = rng.int(3, 10);
      totalMsgReplied = Math.round(totalMsgSent * rng.range(0.0, 0.25));
      emailOpens = rng.int(0, 2);
      emailClicks = 0;
      avgRespMinutes = Math.round(rng.range(400, 1800));
      followUps = rng.int(1, 5);
      successfulFollowUps = Math.round(followUps * rng.range(0.0, 0.2));
      websiteVisits = rng.int(0, 3);
      interestLevel = rng.int(1, 4);
      daysInactive = rng.int(18, Math.min(150, Math.max(20, Math.abs(enquiryOffsetDays))));
    } else {
      // Incomplete interaction history (explicitly tests missing-data handling)
      totalCalls = rng.next() < 0.3 ? null : rng.int(1, 4);
      avgCallDuration = rng.next() < 0.5 ? null : Number(rng.range(3.0, 11.0).toFixed(1));
      totalMsgSent = rng.int(2, 8);
      totalMsgReplied = rng.next() < 0.35 ? null : Math.round(totalMsgSent * rng.range(0.2, 0.7));
      emailOpens = rng.next() < 0.4 ? null : rng.int(1, 5);
      emailClicks = emailOpens === null ? null : rng.int(0, Math.min(3, emailOpens));
      avgRespMinutes = rng.next() < 0.55 ? null : Math.round(rng.range(40, 420));
      followUps = rng.int(1, 4);
      successfulFollowUps = rng.next() < 0.3 ? null : Math.round(followUps * rng.range(0.2, 0.6));
      websiteVisits = rng.next() < 0.45 ? null : rng.int(1, 6);
      interestLevel = rng.next() < 0.25 ? null : rng.int(4, 8);
      daysInactive = rng.next() < 0.35 ? null : rng.int(5, Math.min(55, Math.abs(enquiryOffsetDays)));
    }

    const lastInteractionDate =
      daysInactive !== null
        ? addDays(REFERENCE_DATE_MS, -Math.min(daysInactive, Math.abs(enquiryOffsetDays)))
        : null;

    if (daysInactive !== null) {
      daysInactive = Math.min(daysInactive, Math.abs(enquiryOffsetDays));
    }

    // Compute normalized latent engagement & true conversion probability (with realistic noise + class imbalance ~25%)
    const msgRate =
      totalMsgSent && totalMsgSent > 0 && totalMsgReplied !== null
        ? totalMsgReplied / totalMsgSent
        : 0.32;
    const fupRate =
      followUps && followUps > 0 && successfulFollowUps !== null
        ? successfulFollowUps / followUps
        : 0.28;
    const callNorm = clamp(((totalCalls ?? 1.5) * (avgCallDuration ?? 5)) / 80, 0, 1);
    const respSpeed = 1 / (1 + (avgRespMinutes ?? 240) / 90);
    const webNorm = clamp((websiteVisits ?? 2) / 12, 0, 1);
    const emailNorm = clamp(((emailOpens ?? 2) + (emailClicks ?? 0.5) * 2) / 14, 0, 1);
    const interestNorm = clamp((interestLevel ?? 5) / 10, 0, 1);
    const recencyPenalty = clamp((daysInactive ?? 25) / 60, 0, 1.5);
    const catBoost =
      category === 'Consultation'
        ? 0.45
        : category === 'Pricing enquiry'
          ? 0.3
          : category === 'Product enquiry'
            ? 0.2
            : category === 'Service enquiry'
              ? 0.1
              : -0.25;

    const engScoreRaw =
      (msgRate * 26 +
        fupRate * 22 +
        callNorm * 16 +
        respSpeed * 14 +
        webNorm * 12 +
        emailNorm * 10) *
        (1 - 0.32 * clamp(recencyPenalty, 0, 1));
    const engagementScore =
      archetype === 5 && rng.next() < 0.3
        ? null
        : Number(clamp(engScoreRaw + rng.normal(0, 4), 4, 98).toFixed(1));

    // Latent log-odds with non-linear interactions + realistic random noise so ML isn't trivial 100%
    const linearLogit =
      -4.2 +
      2.15 * msgRate +
      1.75 * fupRate +
      1.2 * callNorm +
      1.35 * respSpeed +
      1.1 * interestNorm +
      0.85 * webNorm +
      0.6 * emailNorm +
      0.75 * (msgRate * fupRate) -
      1.85 * recencyPenalty +
      catBoost +
      rng.normal(0, 0.72); // realistic unmeasured human decision noise

    const conversionProbTrue = sigmoid(linearLogit);
    const conversionStatus = isFeaturedCust1024
      ? 1
      : rng.next() < conversionProbTrue
        ? 1
        : 0;

    const hasIncomplete =
      totalCalls === null ||
      avgCallDuration === null ||
      totalMsgReplied === null ||
      avgRespMinutes === null ||
      successfulFollowUps === null ||
      daysInactive === null;

    const activityStatus = classifyActivity(daysInactive, hasIncomplete);

    customers.push({
      customer_id: customerId,
      customer_name: customerName,
      email,
      phone,
      enquiry_category: category,
      enquiry_date: enquiryDate,
      total_calls: totalCalls,
      average_call_duration: avgCallDuration,
      total_messages_sent: totalMsgSent,
      total_messages_replied: totalMsgReplied,
      email_open_count: emailOpens,
      email_click_count: emailClicks,
      average_response_time_minutes: avgRespMinutes,
      follow_up_count: followUps,
      successful_follow_ups: successfulFollowUps,
      website_visits: websiteVisits,
      product_interest_level: interestLevel,
      last_interaction_date: lastInteractionDate,
      days_since_last_interaction: daysInactive,
      engagement_score: engagementScore,
      customer_activity_status: activityStatus,
      conversion_status: conversionStatus,
      is_synthetic: true,
    });

    // Generate realistic multi-event interaction timeline for every customer
    const numEvents = isFeaturedCust1024
      ? 8
      : clamp((totalCalls ?? 1) + Math.min(4, totalMsgSent ?? 2) + Math.min(3, emailOpens ?? 1), 2, 9);
    const startMs = Date.parse(`${enquiryDate}T09:00:00Z`);
    const endMs = lastInteractionDate
      ? Date.parse(`${lastInteractionDate}T16:30:00Z`)
      : REFERENCE_DATE_MS - 15 * 86400000;
    const spanMs = Math.max(86400000, endMs - startMs);

    const channels: InteractionChannel[] = ['whatsapp', 'phone', 'email', 'website'];
    for (let e = 0; e < numEvents; e++) {
      const frac = numEvents === 1 ? 1 : e / (numEvents - 1);
      const evtTime = new Date(startMs + Math.round(frac * spanMs) + e * 3600000).toISOString();
      let channel: InteractionChannel = rng.pick(channels);
      let outcome: InteractionOutcome;
      let direction: 'outbound' | 'inbound' = 'outbound';
      let duration = 0;
      let respTime: number | null = null;
      let notes = '';

      if (isFeaturedCust1024) {
        const custEvents: Array<{
          ch: InteractionChannel;
          dir: 'outbound' | 'inbound';
          out: InteractionOutcome;
          dur: number;
          rt: number | null;
          note: string;
        }> = [
          { ch: 'website', dir: 'inbound', out: 'visited', dur: 6, rt: null, note: 'Explored enterprise plan & ROI calculator' },
          { ch: 'whatsapp', dir: 'inbound', out: 'replied', dur: 0, rt: 14, note: 'Asked for onboarding timeline and API specs' },
          { ch: 'phone', dir: 'outbound', out: 'completed', dur: 16, rt: 12, note: 'Discovery call covering 45-seat rollout' },
          { ch: 'email', dir: 'outbound', out: 'clicked', dur: 0, rt: 22, note: 'Opened proposal PDF and clicked pricing tier link' },
          { ch: 'whatsapp', dir: 'outbound', out: 'replied', dur: 0, rt: 18, note: 'Confirmed stakeholder demo attendees' },
          { ch: 'phone', dir: 'outbound', out: 'completed', dur: 15, rt: 15, note: 'Technical walkthrough with procurement lead' },
          { ch: 'website', dir: 'inbound', out: 'visited', dur: 8, rt: null, note: 'Reviewed security & SOC2 compliance page' },
          { ch: 'whatsapp', dir: 'inbound', out: 'replied', dur: 0, rt: 19, note: 'Requested final commercial quote for Q1 start' },
        ];
        const ce = custEvents[e % custEvents.length];
        channel = ce.ch;
        direction = ce.dir;
        outcome = ce.out;
        duration = ce.dur;
        respTime = ce.rt;
        notes = ce.note;
      } else {
        if (channel === 'phone') {
          const goodCall = archetype <= 1 || rng.next() < 0.45;
          outcome = goodCall ? 'completed' : 'missed';
          duration = goodCall ? Number(rng.range(4, 18).toFixed(1)) : 0;
          respTime = goodCall ? Math.max(5, Math.round((avgRespMinutes ?? 60) * rng.range(0.6, 1.3))) : null;
          notes = goodCall ? `Discussed ${category.toLowerCase()} requirements` : 'Call went to voicemail; follow-up scheduled';
        } else if (channel === 'whatsapp') {
          const replied = (totalMsgReplied ?? 2) > 0 && (archetype <= 2 || rng.next() < 0.4);
          direction = replied && rng.next() < 0.45 ? 'inbound' : 'outbound';
          outcome = replied ? 'replied' : 'unanswered';
          respTime = replied ? Math.max(4, Math.round((avgRespMinutes ?? 90) * rng.range(0.5, 1.4))) : null;
          notes = replied ? 'Lead replied with timeline and scope questions' : 'Follow-up WhatsApp message awaiting response';
        } else if (channel === 'email') {
          const clicked = (emailClicks ?? 0) > 0 && rng.next() < 0.55;
          const opened = clicked || ((emailOpens ?? 0) > 0 && rng.next() < 0.7);
          outcome = clicked ? 'clicked' : opened ? 'opened' : 'unanswered';
          notes = clicked ? 'Clicked product specification link in follow-up email' : opened ? 'Opened commercial overview email' : 'Email sent, no open recorded';
        } else {
          direction = 'inbound';
          outcome = 'visited';
          duration = Number(rng.range(2, 11).toFixed(1));
          notes = `Viewed ${category.toLowerCase()} documentation and pricing`;
        }
      }

      interactions.push({
        id: `EVT-${customerId}-${e + 1}`,
        customer_id: customerId,
        timestamp: evtTime,
        channel,
        direction,
        outcome,
        duration_minutes: duration,
        response_time_minutes: respTime,
        notes,
      });
    }
  }

  return { customers, interactions };
}
