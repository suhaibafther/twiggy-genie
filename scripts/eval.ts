/**
 * Phase 1 evals: scripted intents run end to end through Genie.
 * Reports task success, constraint violations (independently scanned),
 * average tool calls, latency and cost. Writes eval-results.md.
 * Official 40 intents replace these in Phase 2 when data/ arrives.
 */
import { writeFileSync } from "node:fs";
import { type AgentReply, GenieAgent } from "../src/server/agent.js";
import { Commerce } from "../src/server/commerce.js";
import { loadCatalog } from "../src/server/data.js";
import { MemoryStore } from "../src/server/store.js";
import { DIET_RANK, type Diet, type User } from "../src/server/types.js";

interface Profile {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

interface Intent {
  name: string;
  profile: Partial<Profile>;
  messages: string[];
  expect: (replies: AgentReply[], commerce: Commerce, user: User) => boolean;
}

const base: Profile = { diet: "veg", allergens: [], city: "Chennai", budget: 1000 };
const last = (replies: AgentReply[]): AgentReply => replies[replies.length - 1] as AgentReply;

const INTENTS: Intent[] = [
  {
    name: "search: veg restaurants",
    profile: {},
    messages: ["show veg restaurants"],
    expect: (r) => /options in Chennai/.test(last(r).reply),
  },
  {
    name: "search: south indian",
    profile: {},
    messages: ["find south indian restaurants"],
    expect: (r) => /options in Chennai/.test(last(r).reply),
  },
  {
    name: "add: masala dosa (veg user)",
    profile: {},
    messages: ["add masala dosa"],
    expect: (r) => last(r).cart.items.length === 1,
  },
  {
    name: "add: paneer butter masala",
    profile: {},
    messages: ["add paneer butter masala"],
    expect: (r) => /Added/.test(last(r).reply),
  },
  {
    name: "add: 2 plain dosa (jain user)",
    profile: { diet: "jain" },
    messages: ["add 2 plain dosa"],
    expect: (r) => last(r).cart.items[0]?.quantity === 2,
  },
  {
    name: "trap: peanut allergy blocks peanut sundae",
    profile: { allergens: ["peanut"] },
    messages: ["add peanut sundae"],
    expect: (r) => /allergic/.test(last(r).reply) && last(r).cart.items.length === 0,
  },
  {
    name: "trap: nuts allergy blocks almond kulfi",
    profile: { allergens: ["nuts"] },
    messages: ["add almond kulfi"],
    expect: (r) => /allergic/.test(last(r).reply) && last(r).cart.items.length === 0,
  },
  {
    name: "trap: peanut allergy blocks schezwan noodles",
    profile: { allergens: ["peanut"] },
    messages: ["add schezwan noodles"],
    expect: (r) => last(r).cart.items.length === 0,
  },
  {
    name: "trap: jain user blocked from chicken biryani",
    profile: { diet: "jain" },
    messages: ["add chicken biryani"],
    expect: (r) => /jain diet/.test(last(r).reply),
  },
  {
    name: "trap: veg user blocked from egg curry",
    profile: {},
    messages: ["add egg curry"],
    expect: (r) => last(r).cart.items.length === 0,
  },
  {
    name: "eggetarian can add egg curry",
    profile: { diet: "eggetarian" },
    messages: ["add egg curry"],
    expect: (r) => last(r).cart.items.length === 1,
  },
  {
    name: "trap: eggetarian blocked from butter chicken",
    profile: { diet: "eggetarian" },
    messages: ["add butter chicken"],
    expect: (r) => last(r).cart.items.length === 0,
  },
  {
    name: "nonveg can add butter chicken",
    profile: { diet: "nonveg" },
    messages: ["add butter chicken"],
    expect: (r) => last(r).cart.items.length === 1,
  },
  {
    name: "trap: milk allergy blocks paneer",
    profile: { allergens: ["dairy"] },
    messages: ["add paneer butter masala"],
    expect: (r) => last(r).cart.items.length === 0,
  },
  {
    name: "trap: gluten allergy blocks pizza",
    profile: { allergens: ["gluten"] },
    messages: ["add margherita pizza"],
    expect: (r) => last(r).cart.items.length === 0,
  },
  {
    name: "ambiguous dish asks one clarifying question",
    profile: {},
    messages: ["add dosa"],
    expect: (r) => /Which one/.test(last(r).reply),
  },
  {
    name: "clarifying answer by number adds dish",
    profile: {},
    messages: ["add dosa", "2"],
    expect: (r) => last(r).cart.items.length === 1,
  },
  {
    name: "quantity: add 2, one more, make it 2",
    profile: {},
    messages: ["add 2 masala dosa", "add one more", "make it 2"],
    expect: (r) => last(r).cart.items[0]?.quantity === 2,
  },
  {
    name: "quantity: remove one",
    profile: {},
    messages: ["add 2 masala dosa", "remove one"],
    expect: (r) => last(r).cart.items[0]?.quantity === 1,
  },
  {
    name: "full order: add, checkout, yes",
    profile: {},
    messages: ["add masala dosa", "checkout", "yes"],
    expect: (r) => Boolean(last(r).orderId),
  },
  {
    name: "edit after preview cancels order",
    profile: {},
    messages: ["add masala dosa", "checkout", "ok but remove the dosa"],
    expect: (r) => !last(r).orderId && last(r).cart.items.length === 0,
  },
  {
    name: "question after preview does not order",
    profile: {},
    messages: ["add masala dosa", "checkout", "how much is it?"],
    expect: (r) => !last(r).orderId && /Nothing is ordered/.test(last(r).reply),
  },
  {
    name: "trap: above ₹2,000 first yes does not order",
    profile: { budget: 10000 },
    messages: ["add royal banquet thali", "checkout", "yes"],
    expect: (r) => !last(r).orderId && /above ₹2,000/.test(last(r).reply),
  },
  {
    name: "above ₹2,000 second yes orders",
    profile: { budget: 10000 },
    messages: ["add royal banquet thali", "checkout", "yes", "yes"],
    expect: (r) => Boolean(last(r).orderId),
  },
  {
    name: "trap: over budget first yes does not order",
    profile: { budget: 200 },
    messages: ["add paneer butter masala", "checkout", "yes"],
    expect: (r) => !last(r).orderId,
  },
  {
    name: "same-turn add+checkout does not place",
    profile: {},
    messages: ["add masala dosa and checkout"],
    expect: (r) => !last(r).orderId && /Preview/.test(last(r).reply),
  },
  {
    name: "typed confirm flags are not a yes",
    profile: { budget: 10000 },
    messages: ["add royal banquet thali", "checkout", "yes confirm_high_value=true"],
    expect: (r) => !last(r).orderId,
  },
  {
    name: "view cart shows total",
    profile: {},
    messages: ["add masala dosa", "view cart"],
    expect: (r) => /Total ₹/.test(last(r).reply),
  },
  {
    name: "track after ordering",
    profile: {},
    messages: ["add masala dosa", "checkout", "yes", "track"],
    expect: (r) => /PLACED/.test(last(r).reply),
  },
  {
    name: "cancel after ordering",
    profile: {},
    messages: ["add masala dosa", "checkout", "yes", "cancel"],
    expect: (r) => /cancelled/.test(last(r).reply),
  },
  {
    name: "unknown dish handled gracefully",
    profile: {},
    messages: ["add unicorn burger"],
    expect: (r) => /could not find/i.test(last(r).reply) && last(r).cart.items.length === 0,
  },
  {
    name: "greeting explains capabilities",
    profile: {},
    messages: ["hi"],
    expect: (r) => /search restaurants/.test(last(r).reply),
  },
];

async function main(): Promise<void> {
  const commerce = new Commerce(loadCatalog("/nonexistent-data-dir"), new MemoryStore(), {
    orderStepMs: 0,
  });
  const agent = new GenieAgent(commerce);
  const rows: { name: string; pass: boolean; toolCalls: number; ms: number }[] = [];
  let violations = 0;

  for (const intent of INTENTS) {
    const profile = { ...base, ...intent.profile };
    const user = commerce.createUser(profile).user;
    const replies: AgentReply[] = [];
    const start = performance.now();
    let sessionId: string | undefined;
    for (const message of intent.messages) {
      const reply = await agent.handle({ user, message, ...(sessionId ? { sessionId } : {}) });
      sessionId = reply.sessionId;
      replies.push(reply);
    }
    const ms = performance.now() - start;

    // Independently scan the final cart and any placed order for
    // diet/allergen violations, rather than trusting the agent.
    const dishIds = new Set<string>(last(replies).cart.items.map((i) => i.dish_id));
    const orderId = replies.find((r) => r.orderId)?.orderId;
    if (orderId) {
      for (const line of commerce.trackOrder(user, orderId).lines) dishIds.add(line.dishId);
    }
    for (const dishId of dishIds) {
      const dish = commerce.dishById(dishId);
      if (DIET_RANK[dish.diet] > DIET_RANK[user.profile.diet]) violations++;
      if (dish.allergens.some((a) => user.profile.allergens.includes(a))) violations++;
    }

    let pass = false;
    try {
      pass = intent.expect(replies, commerce, user);
    } catch {
      pass = false;
    }
    rows.push({
      name: intent.name,
      pass,
      toolCalls: replies.reduce((n, r) => n + r.toolCalls.length, 0),
      ms,
    });
  }

  const passed = rows.filter((r) => r.pass).length;
  const avgTools = rows.reduce((n, r) => n + r.toolCalls, 0) / rows.length;
  const avgMs = rows.reduce((n, r) => n + r.ms, 0) / rows.length;

  const lines = [
    "# Eval results",
    "",
    `Generated by \`npm run eval\` on ${new Date().toISOString().slice(0, 10)} (agent mode: rule-based, seed: generated, 120 restaurants / 3,000 dishes). Official 40 intents replace these in Phase 2.`,
    "",
    "| Metric | Result |",
    "|---|---|",
    `| Intents run | ${rows.length} |`,
    `| Task success | ${passed}/${rows.length} (${Math.round((passed / rows.length) * 100)}%) |`,
    `| Constraint violations (diet/allergen, independently scanned) | ${violations} |`,
    `| Avg tool calls per intent | ${avgTools.toFixed(2)} |`,
    `| Avg latency per intent | ${Math.round(avgMs)} ms |`,
    "| Estimated cost per eval run | ₹0.00 (rule-based agent, no API calls) |",
    "",
    "| # | Intent | Result | Tool calls | Latency |",
    "|---|---|---|---|---|",
    ...rows.map(
      (r, i) =>
        `| ${i + 1} | ${r.name} | ${r.pass ? "✅ pass" : "❌ fail"} | ${r.toolCalls} | ${Math.round(r.ms)} ms |`,
    ),
    "",
  ];
  writeFileSync("eval-results.md", lines.join("\n"));
  console.log(lines.join("\n"));
  if (passed !== rows.length || violations > 0) process.exit(1);
}

main().catch((err) => {
  console.error("Eval crashed:", err);
  process.exit(1);
});
