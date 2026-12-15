import { describe, expect, it } from "vitest";
import {
  accountGroup,
  accountLabel,
  connectionStatusFor,
  formatMoney,
  groupAccountsByConnection,
  plaidAccountToRow,
  summarizeBalances,
  toCents,
  type BankAccount,
  type BankConnection,
} from "../src";

let n = 0;
function acct(over: Partial<BankAccount> = {}): BankAccount {
  n++;
  return {
    id: `a${n}`, connection_id: "c1", user_id: "u1", plaid_account_id: `p${n}`,
    name: `Account ${n}`, official_name: null, mask: null, type: "depository", subtype: "checking",
    current_cents: 0, available_cents: null, limit_cents: null, currency: "USD",
    display_name: null, hidden: false, balances_at: null, ...over,
  };
}
function conn(id: string, name: string): BankConnection {
  return {
    id, user_id: "u1", plaid_item_id: `item-${id}`, institution_id: null, institution_name: name,
    status: "ok", error_code: null, last_synced_at: null, created_at: "2026-12-10T00:00:00Z",
  };
}

describe("money", () => {
  it("converts dollars to whole cents without float drift", () => {
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(1234.565)).toBe(123457);
    expect(toCents(-12.5)).toBe(-1250);
    expect(toCents(null)).toBeNull();
    expect(toCents(undefined)).toBeNull();
    expect(toCents(Number.NaN)).toBeNull();
  });
  it("formats cents", () => {
    expect(formatMoney(123456)).toBe("$1,234.56");
    expect(formatMoney(-1200)).toBe("-$12.00");
    expect(formatMoney(123456, "USD", { whole: true })).toBe("$1,235");
  });
});

describe("accounts", () => {
  it("groups Plaid types", () => {
    expect(accountGroup("depository")).toBe("cash");
    expect(accountGroup("credit")).toBe("credit");
    expect(accountGroup("investment")).toBe("investments");
    expect(accountGroup("loan")).toBe("loans");
    expect(accountGroup("brokerage")).toBe("other");
  });
  it("labels with the nickname and last four", () => {
    expect(accountLabel({ name: "Plaid Checking", display_name: null, mask: "0000" })).toBe("Plaid Checking ··0000");
    expect(accountLabel({ name: "Plaid Checking", display_name: "Bills", mask: null })).toBe("Bills");
    expect(accountLabel({ name: "X", display_name: "  ", mask: null })).toBe("X");
  });
  it("sums net worth, treating credit and loans as owed and skipping hidden ones", () => {
    const s = summarizeBalances([
      acct({ type: "depository", current_cents: 500_00 }),
      acct({ type: "depository", current_cents: 250_00 }),
      acct({ type: "investment", current_cents: 10_000_00 }),
      acct({ type: "credit", current_cents: 300_00 }),
      acct({ type: "loan", current_cents: 2_000_00 }),
      acct({ type: "depository", current_cents: 99_99, hidden: true }),
      acct({ type: "depository", current_cents: null }),
    ]);
    expect(s.cash).toBe(750_00);
    expect(s.investments).toBe(10_000_00);
    expect(s.credit).toBe(300_00);
    expect(s.loans).toBe(2_000_00);
    expect(s.assets).toBe(10_750_00);
    expect(s.liabilities).toBe(2_300_00);
    expect(s.netWorth).toBe(8_450_00);
    expect(s.counted).toBe(5);
  });
  it("groups accounts under their bank, sorted", () => {
    const groups = groupAccountsByConnection(
      [conn("c1", "Huntington"), conn("c2", "Capital One")],
      [
        acct({ connection_id: "c1", type: "credit", name: "Card" }),
        acct({ connection_id: "c1", type: "depository", name: "Savings" }),
        acct({ connection_id: "c1", type: "depository", name: "Checking" }),
        acct({ connection_id: "c2", type: "credit", name: "Quicksilver" }),
      ],
    );
    expect(groups.map((g) => g.connection.institution_name)).toEqual(["Capital One", "Huntington"]);
    expect(groups[1]!.accounts.map((a) => a.name)).toEqual(["Checking", "Savings", "Card"]);
  });
});

describe("plaid mapping", () => {
  it("maps a Plaid account to a row in cents", () => {
    const row = plaidAccountToRow(
      {
        account_id: "abc", name: "Plaid Credit Card", mask: "3333", type: "credit", subtype: "credit card",
        balances: { current: 410.1, available: null, limit: 2000, iso_currency_code: "USD" },
      },
      { connection_id: "c1", user_id: "u1" },
      new Date("2026-12-10T05:00:00Z"),
    );
    expect(row).toMatchObject({
      plaid_account_id: "abc", current_cents: 41010, available_cents: null, limit_cents: 200000,
      currency: "USD", official_name: null, balances_at: "2026-12-10T05:00:00.000Z",
    });
  });
  it("turns Plaid errors into a connection status", () => {
    expect(connectionStatusFor(null)).toBe("ok");
    expect(connectionStatusFor("ITEM_LOGIN_REQUIRED")).toBe("needs_login");
    expect(connectionStatusFor("INSTITUTION_DOWN")).toBe("error");
  });
});

import {
  addDaysToKey,
  budgetTotals,
  categoryKeyForPlaid,
  dailySpending,
  limitProgress,
  merchantKey,
  monthElapsed,
  monthLabel,
  monthRange,
  netWorthSeries,
  periodRange,
  scopeAccounts,
  shiftMonth,
  summarizeSpending,
  type BankTransaction,
  type BudgetCategory,
} from "../src";

const cat = (key: string, kind: BudgetCategory["kind"] = "expense", position = 1): BudgetCategory =>
  ({ id: `cat-${key}`, key, name: key, color: "#000000", kind, position, owner_id: null });
const CATS = [cat("groceries"), cat("dining", "expense", 2), cat("other", "expense", 13), cat("income", "income", 20), cat("transfers", "transfer", 21)];

let t = 0;
function tx(over: Partial<BankTransaction> = {}): BankTransaction {
  t++;
  return {
    id: `t${t}`, account_id: "a1", user_id: "u1", plaid_transaction_id: `pt${t}`, date: "2026-12-05",
    authorized_date: null, amount_cents: 1000, currency: "USD", name: "Store", merchant_name: null, logo_url: null,
    pfc_primary: null, pfc_detailed: null, category_id: "cat-groceries", category_by_user: false,
    pending: false, hidden: false, note: null, ...over,
  };
}

describe("plaid categories", () => {
  it("maps detailed codes first, then primary, else Other", () => {
    expect(categoryKeyForPlaid("FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES")).toBe("groceries");
    expect(categoryKeyForPlaid("FOOD_AND_DRINK", "FOOD_AND_DRINK_COFFEE")).toBe("dining");
    expect(categoryKeyForPlaid("LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT")).toBe("transfers");
    expect(categoryKeyForPlaid("LOAN_PAYMENTS", "LOAN_PAYMENTS_CAR_PAYMENT")).toBe("other");
    expect(categoryKeyForPlaid("INCOME", "INCOME_WAGES")).toBe("income");
    expect(categoryKeyForPlaid(null, null)).toBe("other");
  });
  it("normalizes merchants for rules", () => {
    expect(merchantKey({ merchant_name: "  Trader  Joe's ", name: "x" })).toBe("trader joe's");
    expect(merchantKey({ merchant_name: null, name: "ACH DEPOSIT" })).toBe("ach deposit");
  });
});

describe("periods", () => {
  it("builds month, week, year and rolling ranges", () => {
    expect(monthRange("2026-02-10")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(periodRange("last_month", "2026-01-15")).toEqual({ start: "2025-12-01", end: "2025-12-31" });
    // 2026-12-10 is a Thursday
    expect(periodRange("this_week", "2026-12-10", 0)).toEqual({ start: "2026-12-06", end: "2026-12-12" });
    expect(periodRange("this_week", "2026-12-10", 1)).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(periodRange("last_30", "2026-12-10")).toEqual({ start: "2026-11-11", end: "2026-12-10" });
    expect(periodRange("this_year", "2026-12-10")).toEqual({ start: "2026-01-01", end: "2026-12-31" });
    expect(periodRange("last_90", "2026-12-10")).toEqual({ start: "2026-09-12", end: "2026-12-10" });
    expect(periodRange("this_quarter", "2026-12-10")).toEqual({ start: "2026-10-01", end: "2026-12-31" });
    expect(periodRange("this_quarter", "2026-04-01")).toEqual({ start: "2026-04-01", end: "2026-06-30" });
    expect(periodRange("last_quarter", "2026-12-10")).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    expect(periodRange("last_quarter", "2026-02-15")).toEqual({ start: "2025-10-01", end: "2025-12-31" });
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftMonth("2026-12-31", 2)).toBe("2027-02-01");
    expect(monthLabel("2026-12-10")).toBe("December 2026");
  });
});

describe("spending", () => {
  const range = monthRange("2026-12-01");
  it("sums expenses with refunds, keeps income apart, skips transfers, hidden and out-of-range", () => {
    const s = summarizeSpending([
      tx({ amount_cents: 5000 }),
      tx({ amount_cents: -1000 }), // refund
      tx({ amount_cents: 2500, category_id: "cat-dining" }),
      tx({ amount_cents: 999, category_id: null }), // uncategorized → Other
      tx({ amount_cents: -300000, category_id: "cat-income" }),
      tx({ amount_cents: 40000, category_id: "cat-transfers" }),
      tx({ amount_cents: 7000, hidden: true }),
      tx({ amount_cents: 7000, date: "2026-11-30" }),
    ], CATS, range);
    expect(s.spent).toBe(5000 - 1000 + 2500 + 999);
    expect(s.income).toBe(300000);
    expect(s.byCategory.map((c) => [c.category.key, c.cents])).toEqual([["groceries", 4000], ["dining", 2500], ["other", 999]]);
  });
  it("totals per day", () => {
    const days = dailySpending([tx({ date: "2026-12-02", amount_cents: 100 }), tx({ date: "2026-12-02", amount_cents: 50 })], CATS, { start: "2026-12-01", end: "2026-12-03" });
    expect(days).toEqual([{ day: "2026-12-01", cents: 0 }, { day: "2026-12-02", cents: 150 }, { day: "2026-12-03", cents: 0 }]);
  });
});

describe("budget totals", () => {
  const range = monthRange("2026-12-01");
  const lim = (category_id: string | null, amount_cents: number, merchant: string | null = null) =>
    ({ id: `b-${category_id}-${merchant}`, user_id: "u1", family_id: null, category_id, merchant, amount_cents });
  const summary = summarizeSpending([
    tx({ amount_cents: 30000 }), // groceries
    tx({ amount_cents: 12000, category_id: "cat-dining" }),
    tx({ amount_cents: 5000, category_id: "cat-other" }), // no limit
    tx({ amount_cents: -400000, category_id: "cat-income" }),
  ], CATS, range);
  it("sums category limits and projects what's left of income", () => {
    const t = budgetTotals([lim("cat-groceries", 60000), lim("cat-dining", 10000), lim(null, 20000, "target")], summary, 500000);
    expect(t.planned).toBe(70000);
    expect(t.categoryPlanned).toBe(70000);
    expect(t.spent).toBe(47000);
    expect(t.received).toBe(400000);
    // groceries counts in full (60k), dining is already over (12k), other has no limit (5k)
    expect(t.projectedSpend).toBe(77000);
    expect(t.leftover).toBe(500000 - 77000);
  });
  it("uses the overall limit when there is one", () => {
    const t = budgetTotals([lim(null, 100000), lim("cat-groceries", 60000)], summary, 300000);
    expect(t.planned).toBe(100000);
    expect(t.categoryPlanned).toBe(60000);
    expect(t.projectedSpend).toBe(100000);
    expect(t.leftover).toBe(200000);
    expect(budgetTotals([lim(null, 40000)], summary, null)).toMatchObject({ projectedSpend: 47000, leftover: null });
  });
});

describe("limits", () => {
  it("colors by how much is used", () => {
    expect(limitProgress(7900, 10000).state).toBe("ok");
    expect(limitProgress(8000, 10000).state).toBe("warn");
    expect(limitProgress(10000, 10000).state).toBe("warn");
    expect(limitProgress(10001, 10000).state).toBe("over");
    expect(limitProgress(-500, 10000).ratio).toBe(0);
    expect(limitProgress(2500, 10000).remaining).toBe(7500);
  });
  it("knows how far through the month we are", () => {
    const dec = monthRange("2026-12-01");
    expect(monthElapsed(dec, "2026-12-31")).toBe(1);
    expect(monthElapsed(dec, "2027-01-02")).toBe(1);
    expect(monthElapsed(dec, "2026-11-30")).toBe(0);
    expect(monthElapsed(monthRange("2026-11-01"), "2026-11-15")).toBe(0.5);
  });
});

describe("scope", () => {
  const accts = [acct({ id: "mine", user_id: "me" }), acct({ id: "hers", user_id: "her" }), acct({ id: "herbal", user_id: "her" })];
  it("uses my accounts for Mine and shared ones for a family", () => {
    const shares = [
      { account_id: "hers", family_id: "f1", level: "full" as const },
      { account_id: "herbal", family_id: "f1", level: "balance" as const },
      { account_id: "mine", family_id: "f2", level: "full" as const },
    ];
    const mine = scopeAccounts({ kind: "mine" }, accts, shares, "me");
    expect(mine.balances.map((a) => a.id)).toEqual(["mine"]);
    const fam = scopeAccounts({ kind: "family", familyId: "f1" }, accts, shares, "me");
    expect(fam.balances.map((a) => a.id)).toEqual(["hers", "herbal"]);
    expect([...fam.spendingIds]).toEqual(["hers"]);
  });
  it("builds a net worth series carrying balances forward", () => {
    const a = [acct({ id: "chk", type: "depository" }), acct({ id: "cc", type: "credit" })];
    const s = netWorthSeries([
      { account_id: "chk", day: "2026-12-01", current_cents: 1000 },
      { account_id: "cc", day: "2026-12-01", current_cents: 300 },
      { account_id: "chk", day: "2026-12-02", current_cents: 1500 },
    ], a);
    expect(s).toEqual([{ day: "2026-12-01", cents: 700 }, { day: "2026-12-02", cents: 1200 }]);
  });
});

import { spendingByPerson } from "../src";

describe("family members", () => {
  it("splits spending by whose account it was", () => {
    const range = monthRange("2026-12-01");
    const people = spendingByPerson([
      tx({ user_id: "ely", amount_cents: 1000 }),
      tx({ user_id: "ely", amount_cents: 500, category_id: "cat-dining" }),
      tx({ user_id: "katya", amount_cents: 4000 }),
      tx({ user_id: "katya", amount_cents: -200000, category_id: "cat-income" }),
    ], CATS, range);
    expect(people.map((p) => [p.user_id, p.spent, p.income])).toEqual([["katya", 4000, 200000], ["ely", 1500, 0]]);
    expect(people[1]!.byCategory.map((c) => c.category.key)).toEqual(["groceries", "dining"]);
  });
});

import { merchantSpent, overallBudget, spendingByMerchant } from "../src";

describe("merchants", () => {
  it("totals spending per retailer, merging spelling and subtracting refunds", () => {
    const m = spendingByMerchant([
      tx({ merchant_name: "Target", amount_cents: 5000 }),
      tx({ merchant_name: "TARGET ", amount_cents: 2500 }),
      tx({ merchant_name: "Target", amount_cents: -1000 }),
      tx({ merchant_name: "Kroger", amount_cents: 9000 }),
      tx({ merchant_name: "Employer", amount_cents: -500000, category_id: "cat-income" }),
      tx({ merchant_name: null, name: "Card payment", amount_cents: 30000, category_id: "cat-transfers" }),
    ], CATS, monthRange("2026-12-01"));
    expect(m.map((x) => [x.name, x.cents, x.count])).toEqual([["Kroger", 9000, 1], ["Target", 6500, 3]]);
    expect(m[1]!.key).toBe("target");
  });
  it("finds retailer spending and keeps retailer limits out of the overall limit", () => {
    const txs = [tx({ merchant_name: "Target", amount_cents: 5000 }), tx({ merchant_name: "Kroger", amount_cents: 900 })];
    expect(merchantSpent(txs, CATS, monthRange("2026-12-01"), "target")).toBe(5000);
    expect(merchantSpent(txs, CATS, monthRange("2026-12-01"), "costco")).toBe(0);
    const base = { user_id: "u", family_id: null, category_id: null, amount_cents: 100 };
    const limits = [{ ...base, id: "r", merchant: "target", merchant_name: "Target" }, { ...base, id: "o", merchant: null }];
    expect(overallBudget(limits)?.id).toBe("o");
    expect(overallBudget([limits[0]!])).toBeUndefined();
  });
});

import { bucketSizeFor, buckets, daysIn, spendingAverages, spendingSeries } from "../src";

describe("charts", () => {
  it("picks bucket sizes and labels", () => {
    expect(daysIn({ start: "2026-12-01", end: "2026-12-31" })).toBe(31);
    expect(bucketSizeFor(monthRange("2026-12-01"))).toBe("day");
    expect(bucketSizeFor({ start: "2026-09-01", end: "2026-12-10" })).toBe("week");
    expect(bucketSizeFor({ start: "2026-01-01", end: "2026-12-31" })).toBe("month");
    const w = buckets({ start: "2026-11-25", end: "2026-12-10" }, "week");
    expect(w.map((b) => [b.start, b.end, b.label])).toEqual([
      ["2026-11-25", "2026-12-01", "Nov 25–Dec 1"],
      ["2026-12-02", "2026-12-08", "Dec 2–8"],
      ["2026-12-09", "2026-12-10", "Dec 9–10"],
    ]);
    expect(buckets({ start: "2026-01-01", end: "2026-12-31" }).map((b) => b.label)).toHaveLength(12);
  });
  it("builds a series with filters and averages to date", () => {
    const range = monthRange("2026-12-01");
    const txs = [
      tx({ date: "2026-12-01", amount_cents: 1000, merchant_name: "Kroger" }),
      tx({ date: "2026-12-01", amount_cents: 2000, category_id: "cat-dining", merchant_name: "Chipotle" }),
      tx({ date: "2026-12-04", amount_cents: 3000, merchant_name: "Kroger" }),
      tx({ date: "2026-12-04", amount_cents: -100000, category_id: "cat-income" }),
      tx({ date: "2026-12-05", amount_cents: 5000, category_id: "cat-transfers" }),
    ];
    const all = spendingSeries(txs, CATS, range);
    expect(all).toHaveLength(31);
    expect(all[0]).toMatchObject({ spent: 3000, income: 0, count: 2 });
    expect(all[3]).toMatchObject({ spent: 3000, income: 100000 });
    const kroger = spendingSeries(txs, CATS, range, { merchant: "kroger" });
    expect(kroger.reduce((s, p) => s + p.spent, 0)).toBe(4000);
    expect(kroger.reduce((s, p) => s + p.income, 0)).toBe(0);
    const dining = spendingSeries(txs, CATS, range, { categoryId: "cat-dining" });
    expect(dining.reduce((s, p) => s + p.spent, 0)).toBe(2000);

    const avg = spendingAverages(all, range, "2026-12-10");
    expect(avg.days).toBe(10);
    expect(avg.spent).toBe(6000);
    expect(avg.perDay).toBe(600);
    expect(avg.perWeek).toBe(4200);
    expect(avg.perPurchase).toBe(2000);
    expect(avg.savingsRate).toBeCloseTo(0.94);
    expect(spendingAverages(all, range, "2027-02-01").days).toBe(31);
  });
});

import { goalProgress, monthsToPayoff, monthsUntil, requiredSaving, type SavingsGoal } from "../src";

describe("goals", () => {
  const goal = (over: Partial<SavingsGoal>): SavingsGoal => ({
    id: "g", user_id: "u", family_id: null, name: "Goal", kind: "save", account_id: null,
    target_cents: 1_000_00, start_cents: null, saved_cents: 0, monthly_cents: null, target_date: null, ...over,
  });
  it("counts months to a date", () => {
    expect(monthsUntil("2026-12-10", "2027-06-01")).toBe(6);
    expect(monthsUntil("2026-12-10", "2026-12-31")).toBe(1);
  });
  it("tracks a save goal from a linked account and projects the finish", () => {
    const p = goalProgress(goal({ account_id: "a", monthly_cents: 230_00, target_date: "2027-03-01" }),
      acct({ id: "a", current_cents: 400_00 }), "2026-12-10");
    // 81 days from Dec 10 to Mar 1: $7.41/day, $225.49 per average month.
    expect(p).toMatchObject({ done: 400_00, remaining: 600_00, ratio: 0.4, finishMonth: "2027-03-01", neededMonthly: 225_49, onTrack: true, auto: false });
  });
  it("tracks a loan payoff against what was owed at the start", () => {
    const p = goalProgress(goal({ kind: "payoff", account_id: "l", start_cents: 5_000_00, monthly_cents: 300_00 }),
      acct({ id: "l", type: "loan", current_cents: 4_100_00 }), "2026-12-10");
    expect(p).toMatchObject({ done: 900_00, remaining: 4_100_00, finishMonth: "2028-02-01", neededMonthly: null, onTrack: null });
  });
  it("uses the hand-entered amount without an account, and is behind when the plan is too small", () => {
    const p = goalProgress(goal({ saved_cents: 100_00, monthly_cents: 50_00, target_date: "2027-03-01" }), undefined, "2026-12-10");
    expect(p.remaining).toBe(900_00);
    expect(p.neededMonthly).toBe(338_23);
    expect(p.onTrack).toBe(false);
  });
  it("works out the monthly amount from the date when none is set, prorating this month", () => {
    const p = goalProgress(goal({ saved_cents: 100_00, target_date: "2027-03-01" }), undefined, "2026-12-10");
    expect(p).toMatchObject({ auto: true, monthly: 338_23, neededMonthly: 338_23, onTrack: null, finishMonth: "2027-03-01" });
    // 22 days left in December at $11.11/day.
    expect(p.neededThisMonth).toBe(244_45);
    expect(requiredSaving(3_100_00, "2026-12-01", "2027-01-01")).toMatchObject({ days: 31, thisMonth: 3_100_00 });
  });
  it("adds interest to the payoff time", () => {
    expect(monthsToPayoff(1_200_00, 0, 100_00)).toBe(12);
    // $10,000 at 6% paying $200/mo is 58 months.
    expect(monthsToPayoff(10_000_00, 6, 200_00)).toBe(58);
    expect(monthsToPayoff(10_000_00, 12, 100_00)).toBe(Infinity);
    expect(monthsToPayoff(0, 5, 0)).toBe(0);
    const p = goalProgress(goal({ kind: "payoff", account_id: "l", start_cents: 10_000_00, monthly_cents: 200_00 }),
      acct({ id: "l", type: "loan", current_cents: 10_000_00, apr: 6 }), "2026-12-10");
    expect(p.finishMonth).toBe("2031-10-01");
  });
});

import { goalForecast } from "../src";

describe("goal forecast", () => {
  const g = (over: Partial<SavingsGoal>): SavingsGoal => ({
    id: "g", user_id: "u", family_id: null, name: "G", kind: "save", account_id: "a",
    target_cents: 10_000_00, start_cents: null, saved_cents: 0, monthly_cents: 500_00, target_date: null, ...over,
  });
  it("grows savings by the monthly amount plus interest", () => {
    const f = goalForecast(g({}), acct({ id: "a", current_cents: 1_000_00, apr: 12 }), "2026-12-10", 2);
    expect(f.map((x) => x.month)).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
    expect(f.map((x) => x.cents)).toEqual([1_000_00, 1_510_00, 2_025_10]);
  });
  it("pays a loan down to zero, interest included", () => {
    const f = goalForecast(g({ kind: "payoff", start_cents: 1_000_00, monthly_cents: 400_00 }),
      acct({ id: "a", type: "loan", current_cents: 1_000_00, apr: 12 }), "2026-12-10", 4);
    expect(f.map((x) => x.cents)).toEqual([1_000_00, 610_00, 216_10, 0, 0]);
  });
});

import { goalSchedule } from "../src";

describe("goal schedule", () => {
  const g = (over: Partial<SavingsGoal>): SavingsGoal => ({
    id: "g", user_id: "u", family_id: null, name: "G", kind: "save", account_id: null,
    target_cents: 1_000_00, start_cents: null, saved_cents: 0, monthly_cents: 300_00, target_date: null, ...over,
  });
  it("lists fixed monthly deposits on the pay day until the target", () => {
    const s = goalSchedule(g({ pay_day: 15 }), undefined, "2026-12-10");
    expect(s.map((x) => [x.date, x.amount, x.balance])).toEqual([
      ["2026-12-15", 300_00, 300_00], ["2027-01-15", 300_00, 600_00], ["2027-02-15", 300_00, 900_00], ["2027-03-15", 100_00, 1_000_00],
    ]);
    expect(s[3]!.contributed).toBe(1_000_00);
  });
  it("starts next month when this month's pay day has passed", () => {
    expect(goalSchedule(g({ pay_day: 5 }), undefined, "2026-12-10")[0]!.date).toBe("2027-01-05");
  });
  it("with an automatic amount, pays by the day and finishes before the date", () => {
    const s = goalSchedule(g({ monthly_cents: null, target_date: "2027-03-01" }), undefined, "2026-12-10");
    expect(s.map((x) => x.date)).toEqual(["2027-01-01", "2027-02-01"]);
    expect(s[0]!.amount).toBe(Math.ceil((1_000_00 / 81) * 22));
    expect(s[1]!.balance).toBe(1_000_00);
  });
  it("adds loan interest between payments", () => {
    const s = goalSchedule(g({ kind: "payoff", account_id: "l", start_cents: 1_000_00, monthly_cents: 600_00 }),
      acct({ id: "l", type: "loan", current_cents: 1_000_00, apr: 12 }), "2026-12-01");
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ date: "2026-12-01", interest: 0, amount: 600_00, balance: 400_00 });
    expect(s[1]!.interest).toBe(Math.round(400_00 * 0.12 / 365.25 * 31));
    expect(s[1]!.balance).toBe(0);
  });
});

import { splitLeftover } from "../src";

describe("open-ended goals and leftover split", () => {
  const g = (over: Partial<SavingsGoal>): SavingsGoal => ({
    id: "g", user_id: "u1", family_id: null, name: "Brokerage", kind: "save", account_id: null,
    target_cents: null, start_cents: null, saved_cents: 500_00, monthly_cents: 1_000_00, target_date: null, ...over,
  });
  it("keeps going with no target", () => {
    const p = goalProgress(g({}), undefined, "2026-12-10");
    expect(p).toMatchObject({ open: true, done: 500_00, remaining: 0, monthly: 1_000_00, finishMonth: null });
    const s = goalSchedule(g({ pay_day: 15 }), undefined, "2026-12-10");
    expect(s).toHaveLength(12);
    expect(s[0]).toMatchObject({ date: "2026-12-15", amount: 1_000_00, balance: 1_500_00 });
    expect(s[11]!.balance).toBe(12_500_00);
    expect(goalSchedule(g({ monthly_cents: null }), undefined, "2026-12-10")).toEqual([]);
  });
  it("splits the leftover by monthly amount", () => {
    const r = splitLeftover(2_000_00, [{ item: "a", monthly: 500_00 }, { item: "b", monthly: 1_000_00 }, { item: "c", monthly: 0 }]);
    expect(r.rows.map((x) => [x.item, x.share])).toEqual([["b", 0.5], ["a", 0.25]]);
    expect(r.assigned).toBe(1_500_00);
    expect(r.unassigned).toBe(500_00);
    expect(splitLeftover(0, [{ item: "a", monthly: 100 }]).rows[0]!.share).toBeNull();
    expect(splitLeftover(100, [{ item: "a", monthly: 300 }]).unassigned).toBe(-200);
  });
});

import { goalRate, monthsToSave } from "../src";

describe("goal APY", () => {
  const g = (over: Partial<SavingsGoal>): SavingsGoal => ({
    id: "g", user_id: "u1", family_id: null, name: "HYSA", kind: "save", account_id: null,
    target_cents: null, start_cents: null, saved_cents: 10_000_00, monthly_cents: 0, target_date: null, ...over,
  });
  it("grows savings by the APY over a year", () => {
    const f = goalForecast(g({ apy: 5 }), undefined, "2026-12-10", 12);
    expect(f[12]!.cents).toBeGreaterThanOrEqual(10_499_00);
    expect(f[12]!.cents).toBeLessThanOrEqual(10_501_00);
    expect(goalForecast(g({}), undefined, "2026-12-10", 12)[12]!.cents).toBe(10_000_00);
  });
  it("prefers the goal's APY over the account rate, for save goals only", () => {
    const a = acct({ id: "a", apr: 2 });
    expect(goalRate(g({ apy: 4 }), a)).toEqual({ percent: 4, apy: true });
    expect(goalRate(g({}), a)).toEqual({ percent: 2, apy: false });
    expect(goalRate(g({ kind: "payoff", apy: 4 }), a)).toEqual({ percent: 2, apy: false });
  });
  it("reaches a target sooner with interest", () => {
    expect(monthsToSave(0, 1_200_00, 100_00, 0)).toBe(12);
    expect(monthsToSave(0, 1_200_00, 100_00, 0.01)).toBe(12);
    expect(monthsToSave(0, 2_400_00, 100_00, 0.01)).toBeLessThan(24);
    expect(goalProgress(g({ target_cents: 2_000_00, saved_cents: 0, monthly_cents: 100_00, apy: 12 }), undefined, "2026-12-10").finishMonth)
      .toBe("2028-07-01"); // 19 months, vs 20 with no interest
    expect(goalProgress(g({ target_cents: 2_000_00, saved_cents: 0, monthly_cents: 100_00 }), undefined, "2026-12-10").finishMonth)
      .toBe("2028-08-01");
    expect(goalSchedule(g({ target_cents: null, monthly_cents: 100_00, apy: 5 }), undefined, "2026-12-10")[1]!.interest).toBeGreaterThan(0);
  });
});
