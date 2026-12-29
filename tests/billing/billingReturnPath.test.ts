import assert from "node:assert/strict";
import { billingReturnPath, type BillingQuery } from "../../src/lib/billingReturnPath";

async function run() {
  const cases: [BillingQuery, string][] = [
    [{}, "/"],
    [{ next: undefined }, "/"],
    [{ next: "" }, "/"],
    [{ next: ["/reviews", "/sales"] }, "/"],
    [{ next: "/reviews" }, "/reviews"],
    [{ next: "/reviews?location=1&status=open#latest" }, "/reviews?location=1&status=open#latest"],
    [{ next: "/sales?location=Main%20St" }, "/sales?location=Main%20St"],
    [{ next: "/command-center?location=1" }, "/command-center?location=1"],
    [{ next: "/brain" }, "/brain"],
    [{ next: "/settings/billing" }, "/settings/billing"],
    [{ next: "/integrations" }, "/integrations"],
    [{ next: "/social" }, "/social"],
    [{ next: "/billing?next=%2Freviews" }, "/"],
    [{ next: "/billing/" }, "/"],
    [{ next: "/login" }, "/"],
    [{ next: "/auth/continue" }, "/"],
    [{ next: "/api/reviews" }, "/"],
    [{ next: "/_next/static/" }, "/"],
    [{ next: "https://example.invalid/" }, "/"],
    [{ next: "//example.invalid/" }, "/"],
  ];
  for (const [query, expected] of cases) {
    assert.equal(await billingReturnPath(Promise.resolve(query)), expected);
  }
  console.log("PASS — Billing resolved " + cases.length + " asynchronous return-path cases.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
