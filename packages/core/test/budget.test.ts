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
