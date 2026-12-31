import { describe, expect, it } from "vitest";
import { dayUsage, linksOf, reports, withoutAnswer, type DayUsage } from "@/lib/rdap-usage";

const day = (n: number, asked: number, empty: number, share = 0): DayUsage =>
  dayUsage(`2027-01-0${n}`, ["q1:asked", String(asked), "q3:quarter", String(empty), "q4:share", String(share), "emptied", "12:01"])!;

describe("the sums of the registration queries", () => {
  it("adds up the quarters", () => {
    const d = dayUsage("2027-01-01", ["q1:asked", "3", "q2:asked", "4", "q2:cached", "2", "q4:day", "1", "q4:share", "5", "q2:failed", "2", "q3:stopped", "1"])!;
    expect([d.asked, d.cached, linksOf(d), withoutAnswer(d), d.quarters[1].asked, d.emptied]).toEqual([7, 2, 16, 9, 4, null]);
    expect(dayUsage("2027-01-01", [])).toBeNull();
    expect(dayUsage("2027-01-01", undefined)).toBeNull();
  });

  it("reports a day with more than 30 % and at least 20 links without an answer", () => {
    expect(reports([day(1, 40, 20)])).toHaveLength(1);
    expect(reports([day(1, 40, 15, 5)])).toHaveLength(1);
    expect(reports([day(1, 40, 19)])).toEqual([]);
    expect(reports([day(1, 47, 20)])).toEqual([]); // 29.9 %
  });

  it("reports three of seven days with more than 10 %, from 20 links in all on", () => {
    const few = [day(1, 8, 1), day(2, 8, 1), day(3, 7, 1)];
    expect(reports(few)).toHaveLength(1);
    expect(reports(few.slice(0, 2))).toEqual([]);
    expect(reports([day(1, 3, 1), day(2, 3, 1), day(3, 3, 1)])).toEqual([]);
    expect(reports([day(1, 9, 1), day(2, 9, 1), day(3, 9, 1)])).toEqual([]); // exactly 10 %
  });
});
